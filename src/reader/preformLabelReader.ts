/**
 * Reader of the preform pallet label: the contract for the AI model that is not trained yet.
 *
 * The "Preforma por etiqueta" screen only talks to [preformLabelReader]. When the model exists:
 *  1. Export it to ONNX and copy it to `assets/models/` (metro.config.js already bundles .onnx files).
 *  2. Load it in the reader WebView (`src/reader/webview/entry.ts`, a new `op`) and add a method to
 *     `readerBridge`, the same way as the cap box label.
 *  3. Replace `PendingPreformLabelReader` with a class that calls it and returns a [PreformLabelReading].
 * The field keys are those of `PREFORM_FIELDS` (src/domain/fields.ts): they are the spreadsheet columns.
 */

/** One field read from the label. A doubtful reading is marked "Revisar" on the form. */
export interface PreformFieldReading {
  value: string;
  isConfident: boolean;
}

export interface PreformLabelReading {
  isLabelFound: boolean;
  /** Shown to the operator when the label was not found. */
  message: string;
  /** Keyed by PreformField; a missing key means the model did not read that field. */
  fields: Record<string, PreformFieldReading>;
  totalMs: number;
}

export interface PreformLabelReader {
  /** False until the model is installed: the screen then lets the data be typed by hand. */
  readonly isAvailable: boolean;
  /** Reads an upright JPEG photo (base64 without the data: prefix). */
  read(photoBase64: string): Promise<PreformLabelReading>;
}

export const PREFORM_MODEL_MISSING = 'El lector de etiquetas de preforma aún no está instalado. Completa los datos a mano.';

/** Placeholder until the model exists. */
class PendingPreformLabelReader implements PreformLabelReader {
  readonly isAvailable = false;

  async read(): Promise<PreformLabelReading> {
    throw new Error(PREFORM_MODEL_MISSING);
  }
}

export const preformLabelReader: PreformLabelReader = new PendingPreformLabelReader();
