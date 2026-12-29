import type * as Ort from 'onnxruntime-common';
import { rectify, RgbaImage, shrink } from './imageSampling';
import { FieldReading, MAX_PHOTO_SIDE } from './labelReader';
import { cornersToPerspective, PreformCornerDetector } from './preformCornerDetector';
import { votePreformValue } from './preformTextProcessing';
import type { TextRead } from './textProcessing';
import type { OrtModule, TextRecognizer } from './textRecognizer';

/** Size of the straightened preform label. */
export const PREFORM_LABEL_WIDTH = 1000;
export const PREFORM_LABEL_HEIGHT = 1960;

/** Vertical offsets of the readings, as a fraction of the label height. */
const FIRST_OFFSETS = [0, -0.008, 0.008];
const MORE_OFFSETS = [-0.016, 0.016, -0.024, 0.024, -0.032, 0.032];

export interface PreformReadResult {
  isLabelFound: boolean;
  fields: Record<string, FieldReading>;
  rectifiedImage: RgbaImage | null;
  totalMs: number;
}

/**
 * On-device reader of the preform pallet label (PreformLabelReader.kt), separate from the cap one: its own model
 * finds the four corners, the label is straightened and each field is read at its fixed position by PaddleOCR.
 *
 * The corners may be a few pixels off, so each field is read at several heights and the readings vote. Most
 * fields agree with the first three; only the others pay for the rest.
 */
export class PreformLabelEngine {
  private constructor(
    private readonly detector: PreformCornerDetector,
    private readonly recognizer: TextRecognizer,
    private readonly layout: Record<string, number[]>,
  ) {}

  /** [recognizer] is the one of the cap reader: PaddleOCR is loaded only once. */
  static async create(
    ort: OrtModule, cornerModel: Uint8Array, recognizer: TextRecognizer, layout: Record<string, number[]>,
    options: Ort.InferenceSession.SessionOptions = {},
  ): Promise<PreformLabelEngine> {
    const session = await ort.InferenceSession.create(cornerModel, options);
    return new PreformLabelEngine(new PreformCornerDetector(ort, session), recognizer, layout);
  }

  warmUp(): Promise<void> {
    return this.detector.warmUp();
  }

  async read(photo: RgbaImage): Promise<PreformReadResult> {
    const start = performance.now();
    const image = shrink(photo, MAX_PHOTO_SIDE);
    const corners = await this.detector.detect(image);
    if (!corners) return { isLabelFound: false, fields: {}, rectifiedImage: null, totalMs: performance.now() - start };
    const rectified = rectify(image, cornersToPerspective(corners), PREFORM_LABEL_WIDTH, PREFORM_LABEL_HEIGHT);
    const fields = await this.readFields(rectified);
    return {
      // Corners found but nothing readable inside: it is something else, or a useless photo.
      isLabelFound: Object.values(fields).some(f => f.value !== ''),
      fields, rectifiedImage: rectified, totalMs: performance.now() - start,
    };
  }

  private async readFields(rectified: RgbaImage): Promise<Record<string, FieldReading>> {
    const all = Object.keys(this.layout);
    const readings = await this.readAt(rectified, all, FIRST_OFFSETS);
    const doubtful = all.filter(k => !votePreformValue(k, readings[k]).isConfident);
    const extra = await this.readAt(rectified, doubtful, MORE_OFFSETS);
    doubtful.forEach(k => readings[k].push(...extra[k]));
    return Object.fromEntries(all.map(k => [k, this.fieldReading(k, readings[k])]));
  }

  /** Reads [fields] once per vertical offset, all crops in one OCR call. */
  private async readAt(image: RgbaImage, fields: string[], offsets: number[]): Promise<Record<string, TextRead[]>> {
    if (fields.length === 0) return {};
    const crops = fields.flatMap(k => offsets.map(offset => ({ box: this.zoneToPixels(k, offset), isWholeText: false })));
    const texts = await this.recognizer.recognize(image, crops);
    return Object.fromEntries(fields.map((k, i) => [k, texts.slice(i * offsets.length, (i + 1) * offsets.length)]));
  }

  private fieldReading(field: string, list: TextRead[]): FieldReading {
    return {
      ...votePreformValue(field, list), rawText: list[0].text, confidence: list[0].confidence, box: this.zoneToPixels(field, 0),
      alternatives: list.slice(1).map(r => `${r.text} (${r.confidence.toFixed(2)})`).join(' | '),
    };
  }

  private zoneToPixels(field: string, offset: number): number[] {
    const [x0, y0, x1, y1] = this.layout[field];
    return [
      Math.max(0, Math.trunc(x0 * PREFORM_LABEL_WIDTH)),
      Math.max(0, Math.trunc((y0 + offset) * PREFORM_LABEL_HEIGHT)),
      Math.min(PREFORM_LABEL_WIDTH, Math.trunc(x1 * PREFORM_LABEL_WIDTH)),
      Math.min(PREFORM_LABEL_HEIGHT, Math.trunc((y1 + offset) * PREFORM_LABEL_HEIGHT)),
    ];
  }
}
