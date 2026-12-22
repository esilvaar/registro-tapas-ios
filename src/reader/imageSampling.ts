/** RGBA image (same layout as canvas ImageData and jpeg-js). */
export interface RgbaImage {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

const WHITE = 255;

/** Resampling: area average to shrink, bilinear to enlarge. Returns RGB floats (0 to 255). */
export function resample(
  image: RgbaImage, outWidth: number, outHeight: number,
  cropX = 0, cropY = 0, cropWidth = image.width, cropHeight = image.height,
): Float32Array {
  const out = new Float32Array(outWidth * outHeight * 3);
  const stepX = cropWidth / outWidth;
  const stepY = cropHeight / outHeight;
  const enlarging = stepX <= 1 && stepY <= 1;
  let k = 0;
  for (let y = 0; y < outHeight; y++) {
    for (let x = 0; x < outWidth; x++, k += 3) {
      if (enlarging) sampleBilinear(image, cropX + (x + 0.5) * stepX - 0.5, cropY + (y + 0.5) * stepY - 0.5, out, k);
      else areaAverage(image, cropX + x * stepX, cropY + y * stepY, stepX, stepY, out, k);
    }
  }
  return out;
}

/** Bilinear sample at (x, y) written to out[k..k+2]. Outside the image it is white. */
export function sampleBilinear(image: RgbaImage, x: number, y: number, out: Float32Array, k: number): void {
  const { data: d, width: w, height: h } = image;
  if (x < -1 || y < -1 || x > w || y > h) {
    out[k] = WHITE; out[k + 1] = WHITE; out[k + 2] = WHITE;
    return;
  }
  const cx = Math.min(w - 1.001, Math.max(0, x));
  const cy = Math.min(h - 1.001, Math.max(0, y));
  const i = cx | 0;
  const j = cy | 0;
  const fx = cx - i;
  const fy = cy - j;
  const top = (j * w + i) * 4;
  const bottom = top + w * 4;
  for (let c = 0; c < 3; c++) {
    out[k + c] = (d[top + c] * (1 - fx) + d[top + 4 + c] * fx) * (1 - fy) +
      (d[bottom + c] * (1 - fx) + d[bottom + 4 + c] * fx) * fy;
  }
}

/** Average of the source pixels covered by the cell (left, top, stepX × stepY), weighted by area. */
function areaAverage(image: RgbaImage, left: number, top: number, stepX: number, stepY: number, out: Float32Array, k: number) {
  const { data: d, width: w, height: h } = image;
  const bottom = Math.max(top + stepY, top + 1);
  const right = Math.max(left + stepX, left + 1);
  let r = 0, g = 0, b = 0, weight = 0;
  for (let j = Math.floor(top); j < bottom && j < h; j++) {
    const coverY = Math.min(bottom, j + 1) - Math.max(top, j);
    for (let i = Math.floor(left); i < right && i < w; i++) {
      const q = coverY * (Math.min(right, i + 1) - Math.max(left, i));
      const n = (j * w + i) * 4;
      r += d[n] * q; g += d[n + 1] * q; b += d[n + 2] * q; weight += q;
    }
  }
  if (weight > 0) {
    out[k] = r / weight; out[k + 1] = g / weight; out[k + 2] = b / weight;
  }
}

/** Perspective that maps the rectified label (0 to 1) to the photo, divided by [scale]. */
export interface PerspectiveFit {
  params: number[];
  scale: number;
  error: number;
}

/** Straightens the label with the fitted perspective into a [width] × [height] image. */
export function rectify(image: RgbaImage, fit: PerspectiveFit, width: number, height: number): RgbaImage {
  const p = fit.params;
  const data = new Uint8ClampedArray(width * height * 4);
  const rgb = new Float32Array(3);
  let k = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++, k += 4) {
      const u = x / width;
      const v = y / height;
      const q = fit.scale / (p[6] * u + p[7] * v + 1);
      sampleBilinear(image, (p[0] * u + p[1] * v + p[2]) * q, (p[3] * u + p[4] * v + p[5]) * q, rgb, 0);
      data[k] = Math.round(rgb[0]); data[k + 1] = Math.round(rgb[1]); data[k + 2] = Math.round(rgb[2]); data[k + 3] = 255;
    }
  }
  return { data, width, height };
}

/** Reduces the photo so its longest side is at most [maxSide] (area average). */
export function shrink(image: RgbaImage, maxSide: number): RgbaImage {
  const scale = maxSide / Math.max(image.width, image.height);
  if (scale >= 1) return image;
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const rgb = resample(image, width, height);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    data[j] = rgb[i]; data[j + 1] = rgb[i + 1]; data[j + 2] = rgb[i + 2]; data[j + 3] = 255;
  }
  return { data, width, height };
}
