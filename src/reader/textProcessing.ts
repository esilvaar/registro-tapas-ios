import { LabelField } from '../domain/fields';
import { isExistingDate } from '../domain/fieldFormat';
import { RgbaImage } from './imageSampling';

/** One OCR reading of a crop: the text and the lowest confidence of its characters. */
export interface TextRead {
  text: string;
  confidence: number;
}

// ---------------------------------------------------------------- product line splitter

const SEARCH_FROM = 0.35;
const SEARCH_TO = 0.65;
const MAX_GAP_INK = 0.02;

const gray = (image: RgbaImage, x: number, y: number) => {
  const n = (y * image.width + x) * 4;
  return 0.299 * image.data[n] + 0.587 * image.data[n + 1] + 0.114 * image.data[n + 2];
};

/** Otsu threshold of the gray levels inside the box. */
function otsuThreshold(image: RgbaImage, [x0, y0, x1, y1]: number[]): number {
  const histogram = new Array<number>(256).fill(0);
  let count = 0, sum = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const v = Math.trunc(gray(image, x, y));
      histogram[v]++; count++; sum += v;
    }
  }
  let threshold = 128, best = -1, n0 = 0, s0 = 0;
  for (let i = 0; i < 256; i++) {
    n0 += histogram[i];
    s0 += i * histogram[i];
    const n1 = count - n0;
    if (n0 === 0 || n1 === 0) continue;
    const d = s0 / n0 - (sum - s0) / n1;
    const variance = n0 * n1 * d * d;
    if (variance > best) { best = variance; threshold = i; }
  }
  return threshold;
}

function inkFraction(image: RgbaImage, y: number, from: number, until: number, threshold: number): number {
  let dark = 0;
  for (let x = from; x < until; x++) if (gray(image, x, y) <= threshold) dark++;
  return dark / (until - from);
}

/** The product name may be printed in 1 or 2 lines: finds a horizontal cut without ink. */
export function splitTextLines(image: RgbaImage, box: number[]): number[][] {
  const [x0, y0, x1, y1] = box;
  const threshold = otsuThreshold(image, box);
  const margin = Math.round((x1 - x0) / 20);
  const height = y1 - y0;
  let cut = 0, minInk = 1;
  for (let y = y0 + Math.floor(height * SEARCH_FROM); y < y0 + height * SEARCH_TO; y++) {
    const ink = inkFraction(image, y, x0 + margin, x1 - margin, threshold);
    if (ink < minInk) { minInk = ink; cut = y; }
  }
  return minInk < MAX_GAP_INK ? [[x0, y0, x1, cut], [x0, cut, x1, y1]] : [box];
}

// ---------------------------------------------------------------- CTC

/**
 * Greedy CTC decoding of one item of the PaddleOCR batch. In numeric fields ([isWholeText] = false)
 * only the digits count for the confidence: a doubtful ":" must not mark the field for review.
 */
export function decodeCtc(
  alphabet: string[], scores: Float32Array, offset: number, steps: number, classes: number, isWholeText: boolean,
): TextRead {
  let text = '';
  let previous = 0;
  let confidence = 1;
  for (let i = 0; i < steps; i++) {
    const base = offset + i * classes;
    let best = 0, bestScore = -1;
    for (let j = 0; j < classes; j++) {
      if (scores[base + j] > bestScore) { bestScore = scores[base + j]; best = j; }
    }
    if (best !== 0 && best !== previous) {
      const symbol = alphabet[best] ?? '';
      text += symbol;
      if (isWholeText || /\d/.test(symbol)) confidence = Math.min(confidence, bestScore);
    }
    previous = best;
  }
  return { text, confidence };
}

// ---------------------------------------------------------------- field values

const SIX_DIGITS = /(?<!\d)\d{6}(?!\d)/;
const TEN_DIGITS = /(?<!\d)\d{10}(?!\d)/;
const TRAILING_NUMBER = /(\d+)\D*$/;
const TRAILING_QUANTITY = /(\d{1,3}(?:[.,]\d{3})+|\d+)\D*$/;
const DATE = /(?<!\d)(\d{2})\D{0,2}(\d{2})\D{0,2}(20\d{2})(?!\d)/;

function extractDate(text: string): string | null {
  const m = DATE.exec(text);
  if (!m) return null;
  return isExistingDate(Number(m[3]), Number(m[2]), Number(m[1])) ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Keeps only the value of a field from the OCR text. Null if it does not have the expected format. */
export function extractFieldValue(field: string, text: string): string | null {
  switch (field) {
    case LabelField.PRODUCT: {
      const clean = text.replace(/\s+/g, ' ').trim();
      return clean === '' ? null : clean;
    }
    case LabelField.CODE: return SIX_DIGITS.exec(text)?.[0] ?? null;
    case LabelField.ORDER:
    case LabelField.LOT: return TEN_DIGITS.exec(text)?.[0] ?? null;
    case LabelField.BOX: return TRAILING_NUMBER.exec(text)?.[1] ?? null;
    case LabelField.BOX_QUANTITY: return TRAILING_QUANTITY.exec(text)?.[1]?.replace(/[.,]/g, '') ?? null;
    case LabelField.DATE: return extractDate(text);
    default: return null;
  }
}

const MIN_CONFIDENCE = 0.5;

/**
 * The value on which two readings agree (one of them with confidence > 0.5), or null. Sometimes the wider
 * margin sticks the border or the ":" of "FECHA:" to the first digit; a third reading breaks the tie.
 */
export function agreedValue(field: string, readings: TextRead[]): string | null {
  const cleaned = readings.map(r => [extractFieldValue(field, r.text)?.replace(/\s/g, '') ?? null, r.confidence] as const);
  for (let i = 0; i < cleaned.length; i++) {
    for (let j = i + 1; j < cleaned.length; j++) {
      const [a, ca] = cleaned[i];
      const [b, cb] = cleaned[j];
      if (a !== null && a === b && Math.max(ca, cb) > MIN_CONFIDENCE) return extractFieldValue(field, readings[i].text);
    }
  }
  return null;
}
