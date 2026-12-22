import {
  cappingFromJson, CappingRecord, filterToParams, Json, Key, Page, preformFromJson, PreformRecord,
  RecordFilter, SaveResult, saveResultFromJson, SheetApiError, SheetKey, Sheet, SheetStatus,
} from './records';
import { isTrustedRedirect, isWebAppUrl } from './sheetUrlPolicy';

/** URL of the Apps Script Web App and its access key. */
export interface SheetConfig {
  url: string;
  key: string;
}

/** Saves batches of records. It is all the submission queue needs from the spreadsheet. */
export interface RecordUploader {
  /** False while the device has no spreadsheet configured: nothing can be sent. */
  readonly isReady: boolean;
  /** Sends a batch. Saving an ID that is already in the sheet does not duplicate it. */
  save(sheet: string, records: Json[]): Promise<SaveResult>;
}

const ACTION = 'accion';
const SHEET = 'hoja';
const KEY = 'clave';
const PAGE_SIZE = 50;
const TIMEOUT_MS = 45_000;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Body of an API response: JSON with ok = true, or a [SheetApiError] with a readable message. */
export function parseResponse(code: number, body: string): Json {
  let json: Json;
  try {
    json = JSON.parse(body) as Json;
  } catch (e) {
    const message = /<html/i.test(body)
      ? 'La planilla respondió una página: revisa que el Web App esté publicado para "Cualquier usuario".'
      : `Error ${code} de la planilla.`;
    throw new SheetApiError(message, e);
  }
  if (json === null || typeof json !== 'object' || json.ok !== true) {
    throw new SheetApiError(typeof json?.error === 'string' ? json.error : 'Error de la planilla.');
  }
  return json;
}

/**
 * The spreadsheet over the Apps Script Web App (Adapter): GET for queries, POST for changes, always with
 * the access key. The configuration is read on every call, so a new URL or key applies at once.
 */
export class AppsScriptClient implements RecordUploader {
  constructor(private readonly config: () => SheetConfig, private readonly fetchFn: FetchLike = fetch) {}

  get isReady(): boolean {
    const c = this.config();
    return isWebAppUrl(c.url) && c.key.trim() !== '';
  }

  async status(): Promise<SheetStatus> {
    const json = await this.get({ [ACTION]: 'estado' });
    return { spreadsheetName: String(json.planilla ?? ''), url: String(json.url ?? '') };
  }

  /** Raw lists of the "Listas" sheet (operators, formats…). */
  async optionLists(): Promise<Json> {
    const json = await this.get({ [ACTION]: 'listas' });
    if (!json.listas || typeof json.listas !== 'object') throw new SheetApiError('La planilla respondió datos inesperados.');
    return json.listas as Json;
  }

  listCapping(filter: RecordFilter, offset = 0): Promise<Page<CappingRecord>> {
    return this.listPage(Sheet.CAPPING, filter, offset, cappingFromJson);
  }

  listPreforms(filter: RecordFilter, offset = 0): Promise<Page<PreformRecord>> {
    return this.listPage(Sheet.PREFORM, filter, offset, preformFromJson);
  }

  /** Latest valid record with that lot and box, or null. */
  async findDuplicate(sheet: SheetKey, lot: string, box: string): Promise<Json | null> {
    const json = await this.get({ [ACTION]: 'duplicado', [SHEET]: sheet, [Key.LOT]: lot, [Key.BOX]: box });
    return json.registro && typeof json.registro === 'object' ? (json.registro as Json) : null;
  }

  async voidRecord(sheet: SheetKey, id: string): Promise<void> {
    await this.post({ [ACTION]: 'anular', [SHEET]: sheet, [Key.ID]: id });
  }

  async restoreRecord(sheet: SheetKey, id: string): Promise<void> {
    await this.post({ [ACTION]: 'restaurar', [SHEET]: sheet, [Key.ID]: id });
  }

  async save(sheet: string, records: Json[]): Promise<SaveResult> {
    return saveResultFromJson(await this.post({ [ACTION]: 'guardar', [SHEET]: sheet, registros: records }));
  }

  /** One page of a sheet: "count" is the total with the filter, "results" the records of this page. */
  private async listPage<T>(sheet: SheetKey, filter: RecordFilter, offset: number, map: (j: Json) => T): Promise<Page<T>> {
    const json = await this.get({
      ...filterToParams(filter), [ACTION]: 'listar', [SHEET]: sheet, limit: String(PAGE_SIZE), offset: String(offset),
    });
    const results = Array.isArray(json.results) ? (json.results as Json[]) : [];
    return { count: Number(json.count ?? 0), items: results.map(map) };
  }

  private get(params: Record<string, string>): Promise<Json> {
    return this.call(async current => {
      const query = Object.entries({ ...params, [KEY]: current.key })
        .filter(([, v]) => v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');
      return this.send(`${current.url.trim()}?${query}`, { method: 'GET' });
    });
  }

  /** Apps Script answers a POST with a redirect (302) to the response; fetch follows it with a GET. */
  private post(body: Json): Promise<Json> {
    return this.call(current => this.send(current.url.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: JSON.stringify({ ...body, [KEY]: current.key }),
    }));
  }

  private async send(url: string, init: RequestInit): Promise<Json> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await this.fetchFn(url, { ...init, signal: controller.signal });
      if (response.url && response.url !== url && !isTrustedRedirect(response.url)) {
        throw new SheetApiError('La planilla redirigió a un servidor desconocido.');
      }
      return parseResponse(response.status, await response.text());
    } finally {
      clearTimeout(timer);
    }
  }

  private async call(block: (config: SheetConfig) => Promise<Json>): Promise<Json> {
    const current = this.config();
    if (!this.isReady) throw new SheetApiError('Falta configurar la planilla (URL del Web App y clave).');
    try {
      return await block(current);
    } catch (e) {
      if (e instanceof SheetApiError) throw e;
      throw new SheetApiError('No hay conexión con la planilla.', e);
    }
  }
}
