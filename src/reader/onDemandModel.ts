export type ModelState = { kind: 'idle' } | { kind: 'loading' } | { kind: 'ready' } | { kind: 'failed'; message: string };

const RESTARTED = 'El lector se reinició. Toma la foto otra vez.';
const TOO_HEAVY = 'El iPhone cerró el lector por falta de memoria. Cierra otras apps y toca Reintentar.';
/** If iOS kills the page this many times while the model loads, loading it again by itself would never end. */
const MAX_LOST_LOADS = 2;

/**
 * A model that is loaded in the reader page when a screen first needs it, and again by itself if iOS restarts
 * the page. It only keeps the state; [load] does the work and must stop when isCurrent() turns false.
 */
export class OnDemandModel {
  private state: ModelState = { kind: 'idle' };
  private running: Promise<void> | null = null;
  private abandon: (error: Error) => void = () => undefined;
  private isWanted = false;
  private lostLoads = 0;

  constructor(private readonly load: (isCurrent: () => boolean) => Promise<void>, private readonly onChange: () => void) {}

  getState = (): ModelState => this.state;

  /** Loads the model, or waits for the load that is already running. After a failure it tries again. */
  request(): Promise<void> {
    this.isWanted = true;
    if (this.state.kind === 'failed') this.lostLoads = 0;
    return this.running ?? this.begin();
  }

  /** The page is gone, and the model with it. */
  pageLost(): void {
    if (this.state.kind === 'loading') this.lostLoads++;
    this.running = null;
    this.abandon(new Error(RESTARTED));
    if (this.lostLoads >= MAX_LOST_LOADS) this.setState({ kind: 'failed', message: TOO_HEAVY });
    else this.setState({ kind: 'idle' });
  }

  /** The page works again: the model comes back if a screen had asked for it. */
  pageReady(): void {
    if (!this.isWanted || this.running || this.lostLoads >= MAX_LOST_LOADS) return;
    this.begin().catch(e => console.warn('[reader] preform model not reloaded', e));
  }

  private begin(): Promise<void> {
    const lost = new Promise<never>((_, reject) => { this.abandon = reject; });
    const run: Promise<void> = Promise.race([this.load(() => this.running === run), lost]).then(
      () => { this.lostLoads = 0; this.setState({ kind: 'ready' }); },
      e => {
        if (this.running === run) {
          this.running = null;
          this.setState({ kind: 'failed', message: e instanceof Error ? e.message : String(e) });
        }
        throw e;
      },
    );
    this.running = run;
    this.setState({ kind: 'loading' });
    return run;
  }

  private setState(state: ModelState): void {
    this.state = state;
    this.onChange();
  }
}
