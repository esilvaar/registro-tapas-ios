import type * as Ort from 'onnxruntime-common';
import { RgbaImage, resample } from './imageSampling';
import { decodeCtc, TextRead } from './textProcessing';

/** The ONNX Runtime module: onnxruntime-web in the app (WebView), onnxruntime-node in the PC tests. */
export interface OrtModule {
  InferenceSession: { create(model: Uint8Array, options?: Ort.InferenceSession.SessionOptions): Promise<Ort.InferenceSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => Ort.Tensor;
}

/** One piece of the straightened label to read. */
export interface TextCrop {
  /** x0, y0, x1, y1 in pixels. */
  box: number[];
  isWholeText: boolean;
}

const OCR_HEIGHT = 48;
const OCR_MIN_WIDTH = 320;
const OCR_MAX_WIDTH = 960;

/** PaddleOCR. The cap reader and the preform reader share one instance, so the model is in memory only once. */
export class TextRecognizer {
  private constructor(
    private readonly ort: OrtModule, private readonly session: Ort.InferenceSession, private readonly alphabet: string[],
  ) {}

  static async create(
    ort: OrtModule, model: Uint8Array, alphabet: string[], options: Ort.InferenceSession.SessionOptions = {},
  ): Promise<TextRecognizer> {
    return new TextRecognizer(ort, await ort.InferenceSession.create(model, options), alphabet);
  }

  /** One empty pass, so the first real photo does not pay for the preparation. */
  async warmUp(): Promise<void> {
    const x = new this.ort.Tensor('float32', new Float32Array(3 * OCR_HEIGHT * OCR_MIN_WIDTH), [1, 3, OCR_HEIGHT, OCR_MIN_WIDTH]);
    await this.session.run({ [this.session.inputNames[0]]: x });
  }

  /** Crops grouped by tensor width (almost all 320); each group goes in a single batch. */
  async recognize(image: RgbaImage, crops: TextCrop[]): Promise<TextRead[]> {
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
      const result = await this.session.run({ [this.session.inputNames[0]]: x });
      const output = result[this.session.outputNames[0]];
      const steps = Number(output.dims[1]), symbols = Number(output.dims[2]);
      const scores = output.data as Float32Array;
      group.forEach((crop, b) => {
        out[crop.index] = decodeCtc(this.alphabet, scores, b * steps * symbols, steps, symbols, crop.isWholeText);
      });
    }
    return out;
  }
}
