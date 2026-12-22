/**
 * Keys of the fields printed on the cap box label.
 *
 * The string values are a contract: they are the class names of the detection model
 * (`assets/models/field_layout.json`) and the column keys of the Apps Script API. Do not translate them.
 */
export const LabelField = {
  CODE: 'codigo',
  PRODUCT: 'producto',
  ORDER: 'op',
  LOT: 'lote',
  DATE: 'fecha',
  BOX: 'caja',
  BOX_QUANTITY: 'cant_caja',
  /** Detector class that covers the whole label (it is not a field). */
  LABEL: 'etiqueta',
} as const;

/** The 7 fields in label order (same order as the web app and the server). */
export const LABEL_FIELDS: readonly string[] = [
  LabelField.CODE, LabelField.PRODUCT, LabelField.ORDER, LabelField.LOT,
  LabelField.DATE, LabelField.BOX, LabelField.BOX_QUANTITY,
];

/** Fields that "Reconocer" fills in the packaging and capping form, with their on-screen names. */
export const CAPPING_NAMES: Record<string, string> = {
  [LabelField.ORDER]: 'O/P',
  [LabelField.LOT]: 'Lote',
  [LabelField.DATE]: 'Fecha de elaboración',
  [LabelField.BOX]: 'Caja',
};
export const CAPPING_FIELDS: readonly string[] = Object.keys(CAPPING_NAMES);

/** Keys of the preform fields that come from the pallet barcode (API column keys: do not translate). */
export const PreformField = {
  FORMAT: 'formato_preforma',
  RAW_MATERIAL_DATE: 'fecha_mp',
  RESIN: 'resina',
  FIFO: 'fifo',
  LOT: 'lote',
  QUANTITY: 'cantidad',
} as const;

export const PREFORM_NAMES: Record<string, string> = {
  [PreformField.FORMAT]: 'Formato preforma (g)',
  [PreformField.RAW_MATERIAL_DATE]: 'Fecha elaboración materia prima',
  [PreformField.RESIN]: 'Resina',
  [PreformField.FIFO]: 'FIFO',
  [PreformField.LOT]: 'Lote (OP)',
  [PreformField.QUANTITY]: 'Cantidad',
};
export const PREFORM_FIELDS: readonly string[] = Object.keys(PREFORM_NAMES);

/** Work shifts. */
export const SHIFTS = ['A', 'B', 'C'] as const;

/** "Fuera" in the preform inspection test means the pallet is out of spec. */
export const INSPECTION_OUT_OF_SPEC = 'Fuera';
