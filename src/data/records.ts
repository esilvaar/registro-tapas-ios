import { INSPECTION_OUT_OF_SPEC, LabelField, PreformField } from '../domain/fields';
import { DEFAULT_OPTION_LISTS, OptionLists } from '../domain/preformSimulator';

/**
 * Models of the spreadsheet and their translation to and from the JSON of the Apps Script API.
 * The JSON keys are the column keys of the spreadsheet (apps_script/Code.js): do not change them.
 */

/** Sheets of the spreadsheet, as the Apps Script API names them. "preformula" stays to keep the sheet working. */
export const Sheet = { CAPPING: 'tapado', PREFORM: 'preformula' } as const;
export type SheetKey = (typeof Sheet)[keyof typeof Sheet];

export type Json = Record<string, unknown>;

export const Key = {
  ID: 'id',
  REGISTERED_AT: 'registrado',
  DEVICE: 'equipo',
  LOT: 'lote',
  BOX: 'caja',
  PROCESS_DATE: 'fecha_proceso',
  CAPPING_TIME: 'hora_tapado',
  PRODUCTION_DATE: 'fecha_elaboracion',
  AROMA_OK: 'aroma_ok',
  APPEARANCE_OK: 'apariencia_ok',
  SHIFT: 'turno',
  CAPPING_OPERATOR: 'operario',
  LOAD_DATE: 'fecha_carga',
  LOAD_TIME: 'hora_carga',
  PREFORM_OPERATOR: 'operador',
  PRODUCT_FORMAT: 'formato_producir',
  INSPECTION: 'inspeccion',
  NOTES: 'observaciones',
  SCANNED: 'escaneado',
  CORRECTED: 'corregidos',
  BARCODE: 'codigo_barras',
} as const;

export interface CappingRecord {
  id: string;
  processDate: string;
  cappingTime: string;
  order: string;
  lot: string;
  productionDate: string;
  box: string;
  isAromaOk: boolean;
  isAppearanceOk: boolean;
  shift: string;
  operator: string;
}

export interface PreformRecord {
  id: string;
  loadDate: string;
  loadTime: string;
  operator: string;
  shift: string;
  productFormat: string;
  preformFormat: string;
  rawMaterialDate: string;
  resin: string;
  fifo: string;
  lot: string;
  quantity: number | null;
  inspection: string;
  notes: string;
}

export const isCappingCompliant = (r: CappingRecord) => r.isAromaOk && r.isAppearanceOk;
export const isPreformCompliant = (r: PreformRecord) => r.inspection.toLowerCase() !== INSPECTION_OUT_OF_SPEC.toLowerCase();

/** New packaging and capping record, before it gets its ID, timestamp and device. */
export interface CappingDraft {
  processDate: string;
  cappingTime: string;
  order: string;
  lot: string;
  productionDate: string;
  box: string;
  isAromaOk: boolean;
  isAppearanceOk: boolean;
  shift: string;
  operator: string;
  isScanned: boolean;
  correctedFields: string[];
}

/** New preform load record, before it gets its ID, timestamp and device. */
export interface PreformDraft {
  loadDate: string;
  loadTime: string;
  operator: string;
  shift: string;
  productFormat: string;
  fields: Record<string, string>;
  quantity: number;
  inspection: string;
  notes: string;
  barcode: string;
  correctedFields: string[];
}

export interface Page<T> {
  count: number;
  items: T[];
}

/** Filter of the Registros screen. Dates as yyyy-mm-dd; empty values are not sent. */
export interface RecordFilter {
  from: string;
  to: string;
  shift: string;
  query: string;
}

export interface SheetStatus {
  spreadsheetName: string;
  url: string;
}

/** IDs the spreadsheet saved (or already had) and IDs it rejected, with the reason. */
export interface SaveResult {
  saved: Set<string>;
  rejected: Record<string, string>;
}

/** Error of the spreadsheet API, with a message for the operator. */
export class SheetApiError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'SheetApiError';
  }
}

const str = (json: Json, key: string): string => {
  const value = json[key];
  return value === null || value === undefined ? '' : String(value);
};
const bool = (json: Json, key: string): boolean => json[key] === true || json[key] === 'true';

export function cappingFromJson(json: Json): CappingRecord {
  return {
    id: str(json, Key.ID), processDate: str(json, Key.PROCESS_DATE), cappingTime: str(json, Key.CAPPING_TIME),
    order: str(json, LabelField.ORDER), lot: str(json, Key.LOT), productionDate: str(json, Key.PRODUCTION_DATE),
    box: str(json, Key.BOX), isAromaOk: bool(json, Key.AROMA_OK), isAppearanceOk: bool(json, Key.APPEARANCE_OK),
    shift: str(json, Key.SHIFT), operator: str(json, Key.CAPPING_OPERATOR),
  };
}

export function preformFromJson(json: Json): PreformRecord {
  const quantity = json[PreformField.QUANTITY];
  return {
    id: str(json, Key.ID), loadDate: str(json, Key.LOAD_DATE), loadTime: str(json, Key.LOAD_TIME),
    operator: str(json, Key.PREFORM_OPERATOR), shift: str(json, Key.SHIFT), productFormat: str(json, Key.PRODUCT_FORMAT),
    preformFormat: str(json, PreformField.FORMAT), rawMaterialDate: str(json, PreformField.RAW_MATERIAL_DATE),
    resin: str(json, PreformField.RESIN), fifo: str(json, PreformField.FIFO), lot: str(json, PreformField.LOT),
    quantity: quantity === null || quantity === undefined || quantity === '' ? null : Number(quantity),
    inspection: str(json, Key.INSPECTION), notes: str(json, Key.NOTES),
  };
}

export function cappingToJson(d: CappingDraft): Json {
  return {
    [Key.PROCESS_DATE]: d.processDate, [Key.CAPPING_TIME]: d.cappingTime,
    [LabelField.ORDER]: d.order, [Key.LOT]: d.lot, [Key.PRODUCTION_DATE]: d.productionDate, [Key.BOX]: d.box,
    [Key.AROMA_OK]: d.isAromaOk, [Key.APPEARANCE_OK]: d.isAppearanceOk,
    [Key.SHIFT]: d.shift, [Key.CAPPING_OPERATOR]: d.operator,
    [Key.SCANNED]: d.isScanned, [Key.CORRECTED]: d.correctedFields,
  };
}

export function preformToJson(d: PreformDraft): Json {
  return {
    [Key.LOAD_DATE]: d.loadDate, [Key.LOAD_TIME]: d.loadTime,
    [Key.PREFORM_OPERATOR]: d.operator, [Key.SHIFT]: d.shift, [Key.PRODUCT_FORMAT]: d.productFormat,
    ...d.fields,
    [PreformField.QUANTITY]: d.quantity,
    [Key.INSPECTION]: d.inspection, [Key.NOTES]: d.notes,
    [Key.BARCODE]: d.barcode, [Key.SCANNED]: d.barcode !== '',
    [Key.CORRECTED]: d.correctedFields,
  };
}

export const filterToParams = (f: RecordFilter): Record<string, string> =>
  ({ desde: f.from, hasta: f.to, turno: f.shift, q: f.query.trim() });

export function saveResultFromJson(json: Json): SaveResult {
  const saved = Array.isArray(json.guardados) ? json.guardados.map(String) : [];
  const errors = (json.errores ?? {}) as Record<string, unknown>;
  return {
    saved: new Set(saved),
    rejected: Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, String(v)])),
  };
}

/** Lists of the "Listas" sheet; a missing or empty list keeps its default. */
export function optionListsFromJson(json: Json): OptionLists {
  return Object.fromEntries(Object.entries(DEFAULT_OPTION_LISTS).map(([key, defaults]) => {
    const raw = json[key];
    const list = Array.isArray(raw) ? raw.map(String).filter(v => v.trim() !== '') : [];
    return [key, list.length > 0 ? list : defaults];
  }));
}
