import { isValidPreformField } from './fieldFormat';
import { matchOption, optionListOf, OptionLists } from './optionLists';

/** What the reader got for one field. */
interface Reading {
  value: string;
  isConfident: boolean;
  /** Place of the field on the straightened label: x0, y0, x1, y1. */
  box: number[];
}

/**
 * What the preform form knows about one pallet. The label photo and the barcode (only the SSCC, the pallet
 * number) arrive in any order and each one changes only its own part (PreformViewModel.kt).
 */
export interface PreformEntry {
  /** Pallet barcode and its symbology; empty until it is scanned. */
  barcode: string;
  symbology: string;
  values: Record<string, string>;
  /** Reading of the label, or null before the first photo. */
  readings: Record<string, Reading> | null;
  /** What the last photo wrote in each field, to know if the operator changed it. */
  filled: Record<string, string>;
  /** Values printed on the label that the "Listas" sheet does not have. */
  unlisted: Record<string, string>;
}

export const EMPTY_ENTRY: PreformEntry = { barcode: '', symbology: '', values: {}, readings: null, filled: {}, unlisted: {} };

/** True if [code] is not the one already scanned: the form must start again. */
export const isAnotherPallet = (entry: PreformEntry, code: string) => entry.barcode !== '' && entry.barcode !== code;

/** The code of the same pallet keeps the data of the label; the code of another one clears it. */
export function withBarcode(entry: PreformEntry, code: string, symbology: string): PreformEntry {
  return { ...(isAnotherPallet(entry, code) ? EMPTY_ENTRY : entry), barcode: code, symbology };
}

/**
 * Puts a label reading in the form. Fields that are not on the label (FIFO) keep what the operator wrote, and
 * a value that is not in the "Listas" sheet leaves its field empty.
 */
export function withLabel(entry: PreformEntry, readings: Record<string, Reading>, lists: OptionLists): PreformEntry {
  const filled: Record<string, string> = {};
  const unlisted: Record<string, string> = {};
  for (const [field, { value }] of Object.entries(readings)) {
    const option = optionListOf(field) === null ? value : matchOption(field, value, lists);
    filled[field] = option ?? '';
    if (option === null && value !== '') unlisted[field] = value;
  }
  return { ...entry, readings, filled, unlisted, values: { ...entry.values, ...filled } };
}

/** The operator wrote or chose a value. */
export function withValue(entry: PreformEntry, field: string, value: string): PreformEntry {
  const unlisted = Object.fromEntries(Object.entries(entry.unlisted).filter(([k]) => k !== field));
  return { ...entry, unlisted, values: { ...entry.values, [field]: value } };
}

/**
 * An empty field is not marked until saving is attempted; a badly written one is marked at once, and so is one
 * the reader missed or doubted, until the operator changes it.
 */
export function needsReview(entry: PreformEntry, field: string, isSubmitted: boolean): boolean {
  const value = entry.values[field] ?? '';
  const isBadlyWritten = !isValidPreformField(field, value.trim()) && (isSubmitted || value.trim() !== '');
  const reading = entry.readings?.[field];
  const isDoubted = !!reading && (value === '' || (!reading.isConfident && value === entry.filled[field]));
  return isBadlyWritten || isDoubted;
}

/** Why the reader left a list field for review, or null. */
export function optionNotice(entry: PreformEntry, field: string): string | null {
  if (entry.unlisted[field]) return `La etiqueta dice ${entry.unlisted[field]}: agrégalo a la hoja Listas`;
  return entry.readings?.[field] && needsReview(entry, field, false) ? 'No se leyó bien: elígelo de la lista' : null;
}

/** "Reconocida en 2,1 s. Revisa 1 campo marcado." */
export function labelMessage(entry: PreformEntry, totalMs: number): string {
  const toReview = Object.keys(entry.readings ?? {}).filter(k => needsReview(entry, k, false)).length;
  const next = toReview > 0 ? `Revisa ${toReview} ${toReview > 1 ? 'campos marcados' : 'campo marcado'}.`
    : entry.barcode === '' ? 'Escanea el código y completa el registro.' : 'Elige la prueba de inspección y completa el registro.';
  return `Reconocida en ${(totalMs / 1000).toFixed(1).replace('.', ',')} s. ${next}`;
}

/** Message after a scan, for the [entry] before it. */
export function barcodeMessage(entry: PreformEntry, code: string): string {
  if (isAnotherPallet(entry, code)) return 'Es otro pallet: se limpió el formulario. Usa Reconocer para llenar los datos.';
  if (!entry.readings) return 'Código leído. Usa Reconocer para llenar los datos de la etiqueta.';
  return 'Código leído. Revisa los datos, elige la prueba de inspección y guarda.';
}
