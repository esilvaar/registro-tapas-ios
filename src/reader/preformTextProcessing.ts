import { isExistingDate } from '../domain/fieldFormat';
import { PreformField } from '../domain/fields';
import type { TextRead } from './textProcessing';

/** "Clear" without its first letter, which the edge of the crop may cut. */
const CLEAR = 'LEAR';
const GRAMS = /(?<!\d)(\d{2}(?:[.,]\d)?)\s*GR/;
const RESIN = /RC\s?(\d{2})(?!\d)/;
const ORDER = /(?<!\d)0{0,2}([1-9]\d{9})(?!\d)/;
const QUANTITY = /^\D?(\d{4,5})\D?$/;
const DATE = /(?<!\d)(\d{2})\D{0,2}(\d{2})\D{0,2}(20\d{2})(?=\s?\d{2}\D?\d{2}|\D|$)/;

/** "CLEAR UV-PREF. 37 GRS. RECICLADA 15%" is "37 Clear", as the Listas sheet writes it. */
function extractFormat(text: string): string | null {
  const grams = GRAMS.exec(text)?.[1].replace('.', ',');
  return grams && text.includes(CLEAR) ? `${grams} Clear` : null;
}

function extractDate(text: string): string | null {
  const m = DATE.exec(text);
  if (!m) return null;
  return isExistingDate(Number(m[3]), Number(m[2]), Number(m[1])) ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Keeps only the value of a preform field from the OCR text. Null if it does not have the expected format. */
export function extractPreformValue(field: string, text: string): string | null {
  switch (field) {
    case PreformField.FORMAT: return extractFormat(text);
    case PreformField.RESIN: {
      const code = RESIN.exec(text)?.[1];
      return code ? `RC${code}` : null;
    }
    case PreformField.LOT: return ORDER.exec(text)?.[1] ?? null;
    case PreformField.QUANTITY: return QUANTITY.exec(text.trim())?.[1] ?? null;
    case PreformField.RAW_MATERIAL_DATE: return extractDate(text);
    default: return null;
  }
}

export interface PreformVote {
  value: string;
  isConfident: boolean;
}

const MIN_VOTES = 2;
const MIN_CONFIDENCE = 0.5;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/**
 * The value most readings agree on. Confident when at least two readings agree, one of them clear, and no
 * other value has as many votes.
 */
export function votePreformValue(field: string, readings: TextRead[]): PreformVote {
  const votes = new Map<string, number[]>();
  for (const { text, confidence } of readings) {
    const value = extractPreformValue(field, text);
    if (value !== null) votes.set(value, [...(votes.get(value) ?? []), confidence]);
  }
  const [winner, rival] = [...votes].sort(([, a], [, b]) => b.length - a.length || sum(b) - sum(a));
  if (!winner) return { value: '', isConfident: false };
  const [value, confidences] = winner;
  const isAgreed = confidences.length >= MIN_VOTES && confidences.length > (rival?.[1].length ?? 0);
  return { value, isConfident: isAgreed && Math.max(...confidences) > MIN_CONFIDENCE };
}
