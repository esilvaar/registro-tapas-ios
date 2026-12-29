import type * as Ort from 'onnxruntime-common';
import { PerspectiveFit, resample, RgbaImage } from './imageSampling';
import type { OrtModule } from './textRecognizer';

/** The four corners of a label in photo pixels, in reading order: top left, top right, bottom right, bottom left. */
export interface LabelCorners {
  x: number[];
  y: number[];
}

const SIZE = 640;
const LETTERBOX_GRAY = 114 / 255;
const THRESHOLD = 0.5;
const CORNERS = [0, 1, 2, 3];
// Output rows: box (4), score, and x, y, visibility of each corner.
const SCORE_ROW = 4;
const VALUES_PER_CORNER = 3;

/** True if the corners go clockwise without crossing: anything else is not a label seen from the front. */
export function isConvex({ x, y }: LabelCorners): boolean {
  return CORNERS.every(i => {
    const next = (i + 1) % 4, after = (i + 2) % 4;
    return (x[next] - x[i]) * (y[after] - y[next]) - (y[next] - y[i]) * (x[after] - x[next]) > 0;
  });
}

/** Perspective that maps the straightened label (0 to 1) to the photo. */
export function cornersToPerspective({ x, y }: LabelCorners): PerspectiveFit {
  const dx1 = x[1] - x[2], dx2 = x[3] - x[2], dx3 = x[0] - x[1] + x[2] - x[3];
  const dy1 = y[1] - y[2], dy2 = y[3] - y[2], dy3 = y[0] - y[1] + y[2] - y[3];
  const determinant = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / determinant;
  const h = (dx1 * dy3 - dx3 * dy1) / determinant;
  return {
    params: [
      x[1] - x[0] + g * x[1], x[3] - x[0] + h * x[3], x[0],
      y[1] - y[0] + g * y[1], y[3] - y[0] + h * y[3], y[0], g, h,
    ],
    scale: 1,
    error: 0,
  };
}

/** YOLO11n-pose model with one class (the preform label) and its four corners as key points. */
export class PreformCornerDetector {
  constructor(private readonly ort: OrtModule, private readonly session: Ort.InferenceSession) {}

  /** One empty pass, so the first real photo does not pay for the preparation. */
  async warmUp(): Promise<void> {
    await this.run(new Float32Array(3 * SIZE * SIZE).fill(LETTERBOX_GRAY));
  }

  /** Null when no label passes the threshold or its corners do not make sense. */
  async detect(image: RgbaImage): Promise<LabelCorners | null> {
    const scale = SIZE / Math.max(image.width, image.height);
    const width = Math.round(image.width * scale);
    const height = Math.round(image.height * scale);
    const offsetX = (SIZE - width) >> 1;
    const offsetY = (SIZE - height) >> 1;
    const rgb = resample(image, width, height);
    const input = new Float32Array(3 * SIZE * SIZE).fill(LETTERBOX_GRAY);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) for (let c = 0; c < 3; c++) {
      input[(c * SIZE + y + offsetY) * SIZE + x + offsetX] = rgb[(y * width + x) * 3 + c] / 255;
    }
    const { data, anchors } = await this.run(input);
    let best = 0;
    for (let k = 1; k < anchors; k++) if (data[SCORE_ROW * anchors + k] > data[SCORE_ROW * anchors + best]) best = k;
    if (data[SCORE_ROW * anchors + best] < THRESHOLD) return null;
    const value = (corner: number, axis: number) => data[(SCORE_ROW + 1 + corner * VALUES_PER_CORNER + axis) * anchors + best];
    const corners = {
      x: CORNERS.map(i => (value(i, 0) - offsetX) / scale),
      y: CORNERS.map(i => (value(i, 1) - offsetY) / scale),
    };
    return isConvex(corners) ? corners : null;
  }

  private async run(input: Float32Array): Promise<{ data: Float32Array; anchors: number }> {
    const x = new this.ort.Tensor('float32', input, [1, 3, SIZE, SIZE]);
    const outputs = await this.session.run({ [this.session.inputNames[0]]: x });
    const output = outputs[this.session.outputNames[0]];
    return { data: output.data as Float32Array, anchors: Number(output.dims[2]) };
  }
}
