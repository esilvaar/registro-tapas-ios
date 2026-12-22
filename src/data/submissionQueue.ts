import { RecordUploader } from './appsScriptClient';
import { Json, Key } from './records';

/** One queued record and its sheet. The keys "hoja" and "registro" are the format of cola.json: do not change them. */
export interface QueueItem {
  hoja: string;
  registro: Json;
}

/** Where the queue is kept on the device (cola.json). */
export interface QueueStorage {
  load(): Promise<QueueItem[]>;
  save(items: QueueItem[]): Promise<void>;
}

export interface QueueState {
  pendingCount: number;
  isSending: boolean;
  lastError: string | null;
  /** Goes up by one every time something reaches the spreadsheet (to refresh Registros). */
  deliveredBatches: number;
}

export interface QueueOptions {
  storage: QueueStorage;
  uploader: RecordUploader;
  deviceName: string;
  newId: () => string;
  now?: () => string;
  sleep?: (ms: number) => Promise<void>;
}

const CHUNK_SIZE = 50;
const INITIAL_BACKOFF_MS = 5_000;
const MAX_BACKOFF_MS = 120_000;
const NOT_CONFIGURED = 'Falta configurar la planilla.';
const NOT_STORED = 'No se pudo guardar la cola en el equipo (¿memoria llena?). Se enviará igual: no cierres la app.';
const REJECTED_PREFIX = 'Un registro fue rechazado: ';

type Outcome = 'SENT' | 'FAILED' | 'DONE';

/**
 * Submission queue. "Guardar" leaves the record here at once (in a file on the device) and it is sent
 * to the spreadsheet in the background; without WiFi it retries by itself with a growing wait.
 * Every record carries a UUID and the Apps Script does not duplicate an ID, so retrying is safe.
 */
export class SubmissionQueue {
  private items: QueueItem[] = [];
  private loaded: Promise<void>;
  private running: Promise<void> | null = null;
  /** Bumped by retryNow(): a sending loop from an older generation stops waiting and ends. */
  private generation = 0;
  private wake: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private state: QueueState = { pendingCount: 0, isSending: false, lastError: null, deliveredBatches: 0 };
  private readonly now: () => string;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: QueueOptions) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.sleep = options.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
    this.loaded = options.storage.load().then(items => {
      this.items = items;
      this.update({ pendingCount: items.length });
    });
  }

  // ---- observable state (for useSyncExternalStore)

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = (): QueueState => this.state;

  private update(change: Partial<QueueState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach(l => l());
  }

  // ---- public API

  /** Adds a record with its ID, timestamp and device, and returns it. It does not wait for the network. */
  add(sheet: string, record: Json): Json {
    const full: Json = {
      ...record,
      [Key.ID]: this.options.newId(),
      [Key.REGISTERED_AT]: this.now(),
      [Key.DEVICE]: this.options.deviceName,
    };
    void this.enqueue(sheet, full).then(() => this.retryNow());
    return full;
  }

  async enqueue(sheet: string, record: Json): Promise<void> {
    await this.loaded;
    this.items = [...this.items, { hoja: sheet, registro: record }];
    await this.persist();
  }

  /** Latest queued record of that sheet with that lot and box (not yet in the spreadsheet). */
  async findLatest(sheet: string, lot: string, box: string): Promise<Json | null> {
    await this.loaded;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.hoja === sheet && item.registro[Key.LOT] === lot && item.registro[Key.BOX] === box) return item.registro;
    }
    return null;
  }

  /** Sends everything pending; on failure it retries with a growing wait (up to 2 min). */
  startSending(): Promise<void> {
    return this.running ?? this.launch(Promise.resolve());
  }

  /**
   * Retries right now (button "Enviar ahora"): a pending wait is cut short. The new loop starts after the
   * current pass ends, so the same batch is never uploaded twice at the same time.
   */
  retryNow(): Promise<void> {
    this.generation++;
    this.wake?.();
    return this.launch(this.running ?? Promise.resolve());
  }

  private launch(after: Promise<void>): Promise<void> {
    const generation = this.generation;
    const run = after.then(() => this.sendWithRetries(generation)).finally(() => {
      if (this.running === run) this.running = null;
    });
    this.running = run;
    return run;
  }

  // ---- sending

  private async sendWithRetries(generation: number): Promise<void> {
    await this.loaded;
    let backoff = INITIAL_BACKOFF_MS;
    while (generation === this.generation) {
      const outcome = await this.sendOnceSafely();
      if (outcome === 'DONE') break;
      if (outcome === 'SENT') {
        backoff = INITIAL_BACKOFF_MS;
        continue;
      }
      await this.waitOrWake(backoff);
      backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
    }
    if (generation === this.generation) this.update({ isSending: false });
  }

  private waitOrWake(ms: number): Promise<void> {
    return Promise.race([this.sleep(ms), new Promise<void>(resolve => { this.wake = resolve; })]);
  }

  private async sendOnceSafely(): Promise<Outcome> {
    try {
      return await this.sendPendingOnce();
    } catch (e) {
      console.warn('Could not send the queue; it will be retried', e);
      this.update({ lastError: e instanceof Error ? e.message : String(e), isSending: false });
      return 'FAILED';
    }
  }

  /** One pass over the queue. Records the sheet accepted or rejected leave it; the rest stay. */
  async sendPendingOnce(): Promise<Outcome> {
    await this.loaded;
    const batch = [...this.items];
    if (batch.length === 0) return 'DONE';
    if (!this.options.uploader.isReady) {
      this.update({ lastError: NOT_CONFIGURED });
      return 'DONE';
    }
    this.update({ isSending: true });
    const accepted = await this.upload(batch);
    await this.removeAccepted(accepted);
    const lastError = this.state.lastError?.startsWith(REJECTED_PREFIX) ? this.state.lastError : null;
    this.update({
      lastError,
      deliveredBatches: this.state.deliveredBatches + (accepted.size > 0 ? 1 : 0),
    });
    return accepted.size === 0 ? 'DONE' : 'SENT';
  }

  /** Sends the batch grouped by sheet, in chunks. Rejected records (bad format) are not retried. */
  private async upload(batch: QueueItem[]): Promise<Set<string>> {
    const accepted = new Set<string>();
    const bySheet = new Map<string, Json[]>();
    batch.forEach(item => bySheet.set(item.hoja, [...(bySheet.get(item.hoja) ?? []), item.registro]));
    for (const [sheet, records] of bySheet) {
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const result = await this.options.uploader.save(sheet, records.slice(i, i + CHUNK_SIZE));
        result.saved.forEach(id => accepted.add(id));
        Object.keys(result.rejected).forEach(id => accepted.add(id));
        const firstRejection = Object.values(result.rejected)[0];
        if (firstRejection !== undefined) this.update({ lastError: REJECTED_PREFIX + firstRejection });
      }
    }
    return accepted;
  }

  /** Keeps every queued record that was not accepted, including the ones added during the upload. */
  private async removeAccepted(accepted: Set<string>): Promise<void> {
    this.items = this.items.filter(item => !accepted.has(String(item.registro[Key.ID] ?? '')));
    await this.persist();
  }

  /** If the write fails (full storage), the records stay in memory and are still sent. */
  private async persist(): Promise<void> {
    this.update({ pendingCount: this.items.length });
    try {
      await this.options.storage.save(this.items);
    } catch (e) {
      console.error(`Could not write the queue file; ${this.items.length} records stay in memory`, e);
      this.update({ lastError: NOT_STORED });
    }
  }
}
