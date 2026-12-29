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

/** Values used until the sheet answers (and when there is no connection). */
export const DEFAULT_OPTION_LISTS: OptionLists = {
  [OptionListKey.OPERATORS]: ['César Millanao', 'Victor Melihuen', 'Sergio Alarcón T.'],
  [OptionListKey.PRODUCT_FORMATS]: ['Pera', 'Granada', 'Citrus'],
  [OptionListKey.PREFORMS]: ['17 Clear', '19,5 Clear'],
  [OptionListKey.RESINS]: ['Jade RC82', '-------'],
  [OptionListKey.INSPECTION]: ['Dentro', INSPECTION_OUT_OF_SPEC],
};

const LIST_OF: Record<string, string> = {
  [PreformField.FORMAT]: OptionListKey.PREFORMS,
  [PreformField.RESIN]: OptionListKey.RESINS,
};

/** List of the "Listas" sheet that holds the options of a preform field, or null if it is a free text. */
export const optionListOf = (field: string): string | null => LIST_OF[field] ?? null;

const normalize = (text: string) => text.toLowerCase().replace(/\./g, ',').replace(/\s/g, '');

/**
 * The option that matches what the label says ("RC78" is "Jade RC78"), or null if the list does not have it.
 * The spreadsheet rejects values out of its lists, so those must never reach a record.
 */
export function matchOption(field: string, read: string, lists: OptionLists): string | null {
  const wanted = normalize(read);
  if (wanted === '') return null;
  const options = lists[LIST_OF[field]] ?? [];
  return options.find(o => normalize(o) === wanted)
    ?? (field === PreformField.RESIN ? options.find(o => normalize(o).endsWith(wanted)) : undefined)
    ?? null;
}
