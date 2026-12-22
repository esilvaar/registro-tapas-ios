import { INSPECTION_OUT_OF_SPEC, PreformField } from './fields';

/** Keys of the option lists (columns of the "Listas" sheet, as the Apps Script returns them). */
export const OptionListKey = {
  OPERATORS: 'operadores',
  PRODUCT_FORMATS: 'formatos',
  PREFORMS: 'preformas',
  RESINS: 'resinas',
  INSPECTION: 'inspeccion',
} as const;

export type OptionLists = Record<string, string[]>;

/** Resin used when the list has none with a name. */
const DEFAULT_RESIN = 'Jade RC82';

/** Values used until the sheet answers (and when there is no connection). */
export const DEFAULT_OPTION_LISTS: OptionLists = {
  [OptionListKey.OPERATORS]: ['César Millanao', 'Victor Melihuen', 'Sergio Alarcón T.'],
  [OptionListKey.PRODUCT_FORMATS]: ['Pera', 'Granada', 'Citrus'],
  [OptionListKey.PREFORMS]: ['17 Clear', '19,5 Clear'],
  [OptionListKey.RESINS]: [DEFAULT_RESIN, '-------'],
  [OptionListKey.INSPECTION]: ['Dentro', INSPECTION_OUT_OF_SPEC],
};

/** Small deterministic generator (mulberry32) seeded from the code: the same code gives the same data. */
function seededRandom(text: string): (bound: number) => number {
  let seed = 0;
  for (let i = 0; i < text.length; i++) seed = (Math.imul(31, seed) + text.charCodeAt(i)) | 0;
  return bound => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * bound);
  };
}

function dayMonthYearDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/**
 * Test data while the real content of the preform barcodes is unknown.
 * The same code always gives the same data, so a test can be repeated.
 */
export function simulatePreform(code: string, lists: OptionLists): Record<string, string> {
  const random = seededRandom(code);
  const formats = lists[OptionListKey.PREFORMS] ?? DEFAULT_OPTION_LISTS[OptionListKey.PREFORMS];
  const named = (lists[OptionListKey.RESINS] ?? []).filter(r => /\p{L}/u.test(r));
  const resins = named.length > 0 ? named : [DEFAULT_RESIN];
  return {
    [PreformField.FORMAT]: formats[random(formats.length)],
    [PreformField.RAW_MATERIAL_DATE]: dayMonthYearDaysAgo(30 + random(150)),
    [PreformField.RESIN]: resins[random(resins.length)],
    [PreformField.FIFO]: String(1 + random(999)),
    [PreformField.LOT]: '75000' + (13000 + random(1000)),
    [PreformField.QUANTITY]: String(13400 + random(150)),
  };
}
