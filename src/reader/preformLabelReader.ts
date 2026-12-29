/**
 * Reader of the preform pallet label, as the Preforma screen uses it. The models run in the reader WebView
 * (webview/entry.ts, on preformLabelEngine.ts); readerBridge.tsx sends them there.
 * The field keys are those of `PREFORM_FIELDS` (src/domain/fields.ts): they are the spreadsheet columns.
 */
import type { FieldReading } from './labelReader';
import type { ModelState } from './onDemandModel';
import { readerBridge } from './readerBridge';

export interface PreformLabelReading {
  isLabelFound: boolean;
  /** Shown to the operator when the label was not found. */
  message: string;
  /** Keyed by PreformField. FIFO is not on the label, so it is never here. */
  fields: Record<string, FieldReading>;
  /** Straightened label (1000 × 1960) as a JPEG data URL. */
  rectifiedImage: string | null;
  totalMs: number;
}

export interface PreformLabelReader {
  /** Loads the model ahead of the first photo. A failure is shown by [getState], and [read] tries again. */
  preload(): void;
  /** "Reintentar" after a failed load. */
  retry(): void;
  /** Reads an upright JPEG photo (base64 without the data: prefix). */
  read(photoBase64: string): Promise<PreformLabelReading>;
  subscribe(listener: () => void): () => void;
  getState(): ModelState;
}

const NOT_FOUND = 'No encontré la etiqueta de la preforma. Encuádrala completa y toma otra foto.';

export const preformLabelReader: PreformLabelReader = {
  preload: () => { readerBridge.preformModel.request().catch(e => console.warn('[reader] preform model not loaded', e)); },
  // If the page itself failed it starts again from zero, and brings this model back.
  retry: () => { if (readerBridge.getState().kind === 'failed') readerBridge.retry(); else preformLabelReader.preload(); },
  async read(photoBase64) {
    const result = await readerBridge.readPreform(photoBase64);
    return { ...result, message: result.isLabelFound ? '' : NOT_FOUND };
  },
  subscribe: readerBridge.subscribe,
  getState: readerBridge.preformModel.getState,
};
