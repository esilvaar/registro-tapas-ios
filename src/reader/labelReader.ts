import type * as Ort from 'onnxruntime-common';
import { LABEL_FIELDS, LabelField } from '../domain/fields';
import { RgbaImage, rectify, resample, shrink } from './imageSampling';
import { Detection, PerspectiveFitter } from './perspectiveFitter';
import { agreedValue, decodeCtc, extractFieldValue, splitTextLines, TextRead } from './textProcessing';

/** What the reader got for one field. */
export interface FieldReading {
  /** The cleaned value ("" if nothing valid was read). */
  value: string;
  /** Text of the first reading, as the OCR returned it. */
  rawText: string;
  confidence: number;
  /** Two readings agreed; otherwise the operator must review the field. */
  isConfident: boolean;
  /** Field box on the rectified label (1000 × 960): x0, y0, x1, y1. */
  box: number[];
  alternatives: string;
}

/** Result of reading one photo, with timings (ms). */
export interface ReadResult {
  isLabelFound: boolean;
  fields: Record<string, FieldReading>;
  rectifiedImage: RgbaImage | null;
  isDoubtful: boolean;
  fitError: number;
  detectedCount: number;
  totalMs: number;
  detectionMs: number;
  ocrMs: number;
}

/** The ONNX Runtime module: onnxruntime-web in the app (WebView), onnxruntime-node in the PC tests. */
export interface OrtModule {
  InferenceSession: { create(model: Uint8Array, options?: Ort.InferenceSession.SessionOptions): Promise<Ort.InferenceSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => Ort.Tensor;
}

export const RECTIFIED_WIDTH = 1000;
export const RECTIFIED_HEIGHT = 960;
/** The photo is reduced to this longest side before reading. */
export const MAX_PHOTO_SIDE = 2400;

const DETECTOR_SIZE = 640;
const LETTERBOX_GRAY = 114 / 255;
const DETECTION_THRESHOLD = 0.35;
const OCR_HEIGHT = 48;
const OCR_MIN_WIDTH = 320;
const OCR_MAX_WIDTH = 960;
const MIN_KNOWN_FIELDS = 5;
const DOUBTFUL_FIT_ERROR = 0.012;
const MARGINS = [0, 0.006];
const TIE_BREAK_MARGIN = 0.003;

/** The model metadata holds the classes as "{0: 'etiqueta', 1: 'cant_caja', ...}" near the end of the file. */
export function parseClassNames(model: Uint8Array): string[] {
  const tail = model.subarray(Math.max(0, model.length - 6000));
  let text = '';
  for (let i = 0; i < tail.length; i++) text += String.fromCharCode(tail[i]);
  const match = /\{0: '[^}]*\}/.exec(text);
  return match ? [...match[0].matchAll(/\d+: '([^']*)'/g)].map(m => m[1]) : [];
}

/** field_layout.json: known fields first, in label order. */
function orderLayout(layout: Record<string, number[]>): Record<string, number[]> {
  const ordered: Record<string, number[]> = {};
  LABEL_FIELDS.filter(k => k in layout).forEach(k => { ordered[k] = layout[k]; });
  Object.keys(layout).filter(k => !LABEL_FIELDS.includes(k)).forEach(k => { ordered[k] = layout[k]; });
  return ordered;
}

interface TextCrop {
  box: number[];
  isWholeText: boolean;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * On-device label reader: YOLO11n finds the label and its fields, the label is straightened with the fitted
 * perspective and each field is read by PaddleOCR. Direct port of LabelReader.kt of the Android app (same
 * numbers and thresholds), so it reads the same as the Zebra, the web app and the server.
 */
export class LabelReader {
  private readonly fitter: PerspectiveFitter;
  readonly fieldLayout: Record<string, number[]>;

  private constructor(
    private readonly ort: OrtModule,
    private readonly detector: Ort.InferenceSession,
    private readonly recognizer: Ort.InferenceSession,
    readonly classes: string[],
    private readonly alphabet: string[],
    layout: Record<string, number[]>,
  ) {
    this.fieldLayout = orderLayout(layout);
    this.fitter = new PerspectiveFitter({ [LabelField.LABEL]: [0, 0, 1, 1], ...this.fieldLayout });
  }

  static async create(
    ort: OrtModule, detectorModel: Uint8Array, ocrModel: Uint8Array,
    alphabet: string[], layout: Record<string, number[]>, options: Ort.InferenceSession.SessionOptions = {},
  ): Promise<LabelReader> {
    const classes = parseClassNames(detectorModel);
    if (Object.keys(layout).filter(k => classes.includes(k)).length < MIN_KNOWN_FIELDS) {
      throw new Error('label_detector.onnx no es un modelo de estas etiquetas');
    }
    const detector = await ort.InferenceSession.create(detectorModel, options);
    const recognizer = await ort.InferenceSession.create(ocrModel, options);
    return new LabelReader(ort, detector, recognizer, classes, alphabet, layout);
  }

  /** One empty pass of each model, so the first real photo does not pay for the preparation. */
  async warmUp(): Promise<void> {
    await this.runDetector(new Float32Array(3 * DETECTOR_SIZE * DETECTOR_SIZE).fill(LETTERBOX_GRAY));
    const x = new this.ort.Tensor('float32', new Float32Array(3 * OCR_HEIGHT * OCR_MIN_WIDTH), [1, 3, OCR_HEIGHT, OCR_MIN_WIDTH]);
    await this.recognizer.run({ [this.recognizer.inputNames[0]]: x });
  }

  async read(photo: RgbaImage): Promise<ReadResult> {
    const start = now();
    const image = shrink(photo, MAX_PHOTO_SIDE);
    const detections = await this.detect(image);
    const fit = this.fitter.fit(detections, image.width, image.height);
    const detected = now();
    const detectedCount = Object.keys(detections).length;
    if (!fit) {
      return {
        isLabelFound: false, fields: {}, rectifiedImage: null, isDoubtful: false, fitError: 0, detectedCount,
        totalMs: detected - start, detectionMs: detected - start, ocrMs: 0,
      };
    }
    const rectified = rectify(image, fit, RECTIFIED_WIDTH, RECTIFIED_HEIGHT);
    const fields = this.buildFieldReadings(await this.readAllFields(rectified));
    const end = now();
    return {
      isLabelFound: true, fields, rectifiedImage: rectified, isDoubtful: fit.error > DOUBTFUL_FIT_ERROR,
      fitError: fit.error, detectedCount, totalMs: end - start, detectionMs: detected - start, ocrMs: end - detected,
    };
  }

  // ---------------------------------------------------------------- detection

  private async detect(image: RgbaImage): Promise<Record<string, Detection>> {
    const scale = DETECTOR_SIZE / Math.max(image.width, image.height);
    const width = Math.round(image.width * scale);
    const height = Math.round(image.height * scale);
    const offsetX = (DETECTOR_SIZE - width) >> 1;
    const offsetY = (DETECTOR_SIZE - height) >> 1;
    const rgb = resample(image, width, height);
    const plane = DETECTOR_SIZE * DETECTOR_SIZE;
    const input = new Float32Array(3 * plane).fill(LETTERBOX_GRAY);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
      input[c * plane + (y + offsetY) * DETECTOR_SIZE + x + offsetX] = rgb[(y * width + x) * 3 + c] / 255;
    }
    const { data, anchors } = await this.runDetector(input);
    const detections: Record<string, Detection> = {};
    this.classes.forEach((name, i) => {
      const base = (4 + i) * anchors;
      let best = 0, score = -1;
      for (let k = 0; k < anchors; k++) if (data[base + k] > score) { score = data[base + k]; best = k; }
      if (score <= DETECTION_THRESHOLD) return;
      const cx = data[best], cy = data[anchors + best];
      const hw = data[2 * anchors + best] / 2, hh = data[3 * anchors + best] / 2;
      detections[name] = {
        box: [(cx - hw - offsetX) / scale, (cy - hh - offsetY) / scale, (cx + hw - offsetX) / scale, (cy + hh - offsetY) / scale],
        confidence: score,
      };
    });
    return detections;
  }

  private async runDetector(input: Float32Array): Promise<{ data: Float32Array; anchors: number }> {
    const x = new this.ort.Tensor('float32', input, [1, 3, DETECTOR_SIZE, DETECTOR_SIZE]);
    const outputs = await this.detector.run({ [this.detector.inputNames[0]]: x });
    const output = outputs[this.detector.outputNames[0]];
    return { data: output.data as Float32Array, anchors: Number(output.dims[2]) };
  }

  // ---------------------------------------------------------------- OCR

  /** Two readings per field (margins 0 and 0.006) and a third one for the fields where they disagree. */
  private async readAllFields(rectified: RgbaImage): Promise<Record<string, TextRead[]>> {
    const fields = Object.keys(this.fieldLayout);
    const readings = await this.readAtMargins(rectified, fields, MARGINS);
    const ties = fields.filter(k => agreedValue(k, readings[k]) === null);
    if (ties.length > 0) {
      const extra = await this.readAtMargins(rectified, ties, [TIE_BREAK_MARGIN]);
      ties.forEach(k => readings[k].push(...extra[k]));
    }
    return readings;
  }

  private buildFieldReadings(readings: Record<string, TextRead[]>): Record<string, FieldReading> {
    const out: Record<string, FieldReading> = {};
    for (const [field, zone] of Object.entries(this.fieldLayout)) {
      const list = readings[field];
      const agreed = agreedValue(field, list);
      const fallback = list.map(r => extractFieldValue(field, r.text)).find(v => v !== null) ?? '';
      out[field] = {
        value: agreed ?? fallback, rawText: list[0].text, confidence: list[0].confidence, isConfident: agreed !== null,
        box: this.zoneToPixels(zone, 0),
        alternatives: list.slice(1).map(r => `${r.text} (${r.confidence.toFixed(2)})`).join(' | '),
      };
    }
    return out;
  }

  /** Reads [fields] once per margin, all crops in one OCR batch per tensor width. */
  private async readAtMargins(image: RgbaImage, fields: string[], margins: number[]): Promise<Record<string, TextRead[]>> {
    const crops: { field: string; margin: number; crop: TextCrop }[] = [];
    for (const field of fields) {
      margins.forEach((margin, index) => {
        const box = this.zoneToPixels(this.fieldLayout[field], margin);
        const boxes = field === LabelField.PRODUCT ? splitTextLines(image, box) : [box];
        boxes.forEach(b => crops.push({ field, margin: index, crop: { box: b, isWholeText: field === LabelField.PRODUCT } }));
      });
    }
    const texts = await this.recognize(image, crops.map(c => c.crop));
    const out: Record<string, TextRead[]> = {};
    for (const field of fields) {
      out[field] = margins.map((_, index) => {
        const parts = texts.filter((_, i) => crops[i].field === field && crops[i].margin === index);
        return {
          text: parts.map(p => p.text).join(' '),
          confidence: parts.length > 0 ? Math.min(...parts.map(p => p.confidence)) : 0,
        };
      });
    }
    return out;
  }

  /** Crops grouped by tensor width (almost all 320); each group goes in a single batch. */
  private async recognize(image: RgbaImage, crops: TextCrop[]): Promise<TextRead[]> {
    const prepared = crops.map((crop, index) => {
      const [x0, y0, x1, y1] = crop.box;
      const w = x1 - x0, h = y1 - y0;
      const width = Math.max(OCR_HEIGHT, Math.min(OCR_MAX_WIDTH, Math.ceil((OCR_HEIGHT * w) / h)));
      const pixels = resample(image, width, OCR_HEIGHT, x0, y0, w, h);
      return { index, width, tensorWidth: Math.max(OCR_MIN_WIDTH, width), pixels, isWholeText: crop.isWholeText };
    });
    const out = new Array<TextRead>(crops.length);
    const groups = new Map<number, typeof prepared>();
    prepared.forEach(p => groups.set(p.tensorWidth, [...(groups.get(p.tensorWidth) ?? []), p]));
    for (const [tensorWidth, group] of groups) {
      const plane = OCR_HEIGHT * tensorWidth;
      const input = new Float32Array(group.length * 3 * plane);
      group.forEach((crop, b) => {
        const base = b * 3 * plane;
        for (let y = 0; y < OCR_HEIGHT; y++) for (let x = 0; x < crop.width; x++) for (let c = 0; c < 3; c++) {
          // BGR, from -1 to 1, padded with zeros up to the tensor width.
          input[base + c * plane + y * tensorWidth + x] = crop.pixels[(y * crop.width + x) * 3 + 2 - c] / 127.5 - 1;
        }
      });
      const x = new this.ort.Tensor('float32', input, [group.length, 3, OCR_HEIGHT, tensorWidth]);
      const result = await this.recognizer.run({ [this.recognizer.inputNames[0]]: x });
      const output = result[this.recognizer.outputNames[0]];
      const steps = Number(output.dims[1]), symbols = Number(output.dims[2]);
      const scores = output.data as Float32Array;
      group.forEach((crop, b) => {
        out[crop.index] = decodeCtc(this.alphabet, scores, b * steps * symbols, steps, symbols, crop.isWholeText);
      });
    }
    return out;
  }

  private zoneToPixels(zone: number[], margin: number): number[] {
    return [
      Math.max(0, Math.trunc((zone[0] - margin) * RECTIFIED_WIDTH)),
      Math.max(0, Math.trunc((zone[1] - margin) * RECTIFIED_HEIGHT)),
      Math.min(RECTIFIED_WIDTH, Math.trunc((zone[2] + margin) * RECTIFIED_WIDTH)),
      Math.min(RECTIFIED_HEIGHT, Math.trunc((zone[3] + margin) * RECTIFIED_HEIGHT)),
    ];
  }
}
