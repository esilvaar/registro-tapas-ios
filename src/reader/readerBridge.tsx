import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { useRef } from 'react';
import { View } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import alphabet from '../../assets/models/alphabet.json';
import fieldLayout from '../../assets/models/field_layout.json';
import preformLayout from '../../assets/models/preform_layout.json';
import type { FieldReading } from './labelReader';
import { OnDemandModel } from './onDemandModel';
import { READER_HTML } from './webview/readerHtml.generated';

/** What the form shows after reading a photo. */
export interface LabelScan {
  isLabelFound: boolean;
  message: string;
  fields: Record<string, FieldReading>;
  /** Rectified label (1000 × 960) as a JPEG data URL. */
  rectifiedImage: string | null;
  totalMs: number;
  isDoubtful: boolean;
}

export type ReaderState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'failed'; message: string };

/** Base64 travels to the WebView in pieces: one huge injectJavaScript can stall WKWebView. */
const CHUNK = 512 * 1024;
const NOT_FOUND = 'No encontré la etiqueta completa. Acércate, ponla derecha y toma otra foto.';

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };
/** What the bridge needs from the WebView instance. */
interface PageHandle {
  injectJavaScript(script: string): void;
  reload(): void;
}

/**
 * Talks to the hidden WebView where the reader runs (src/reader/webview/entry.ts). It sends the
 * WebAssembly and the cap models once at start, the preform model when its screen opens, and then one photo
 * per reading.
 */
class ReaderBridge {
  private webView: PageHandle | null = null;
  private pending = new Map<string, Pending>();
  private sequence = 0;
  private pageReady: () => void = () => undefined;
  private pageLoaded = new Promise<void>(resolve => { this.pageReady = resolve; });
  private listeners = new Set<() => void>();
  state: ReaderState = { kind: 'loading' };
  private starting: Promise<void> | null = null;
  readonly preformModel = new OnDemandModel(isCurrent => this.loadPreform(isCurrent), () => this.listeners.forEach(l => l()));

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getState = () => this.state;

  private setState(state: ReaderState) {
    this.state = state;
    this.listeners.forEach(l => l());
  }

  /** iOS may kill the WebView process (low memory): forget its state; the page loads the models again. */
  reset() {
    this.pending.forEach(p => p.reject(new Error('El lector se reinició. Toma la foto otra vez.')));
    this.pending.clear();
    this.starting = null;
    this.pageLoaded = new Promise<void>(resolve => { this.pageReady = resolve; });
    this.setState({ kind: 'loading' });
    this.preformModel.pageLost();
  }

  /** "Reintentar" after a failed start: reloads the page, which starts again from zero. */
  retry() {
    this.reset();
    this.webView?.reload();
  }

  attach(webView: PageHandle | null) {
    this.webView = webView;
  }

  onMessage = (event: WebViewMessageEvent) => {
    let message: { type: string; id?: string; value?: unknown; message?: string };
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      console.warn('reader page sent a message that is not JSON:', event.nativeEvent.data.slice(0, 200));
      return;
    }
    if (message.type === 'ready') this.pageReady();
    if (message.type === 'log') console.warn('reader page:', message.message);
    const waiting = message.id ? this.pending.get(message.id) : undefined;
    if (!waiting || !message.id) return;
    this.pending.delete(message.id);
    if (message.type === 'error') waiting.reject(new Error(message.message ?? 'Error del lector'));
    else waiting.resolve(message.value);
  };

  /** Loads the models in the page (once); later calls wait for the same start. */
  start(): Promise<void> {
    this.starting ??= this.load().then(
      () => { this.setState({ kind: 'ready' }); this.preformModel.pageReady(); },
      e => {
        console.error('[reader] load failed', e);
        this.setState({ kind: 'failed', message: `No se pudo cargar el lector: ${e instanceof Error ? e.message : e}` });
      },
    );
    return this.starting;
  }

  /** Each step is logged, so the Metro terminal shows where a failed start stopped. */
  private async load() {
    const started = Date.now();
    const step = (text: string) => console.log(`[reader] ${text} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
    await this.pageLoaded;
    step('page ready');
    /* eslint-disable @typescript-eslint/no-require-imports -- Metro bundles assets only through require() */
    const [wasm, detector, ocr] = await Asset.loadAsync([
      require('../../assets/reader/ort-wasm-simd-threaded.wasm'),
      require('../../assets/models/label_detector.onnx'),
      require('../../assets/models/ocr.onnx'),
    ]);
    /* eslint-enable @typescript-eslint/no-require-imports */
    step(`assets downloaded: ${[wasm, detector, ocr].map(a => a.localUri ?? a.uri).join(', ')}`);
    const send = async (asset: Asset) => {
      const base64 = await new File(asset.localUri ?? asset.uri).base64();
      const id = await this.sendBinary(base64);
      step(`${asset.name}.${asset.type} sent (${(base64.length / 1048576).toFixed(1)} MB base64)`);
      return id;
    };
    const binaries = { wasm: await send(wasm), detector: await send(detector), ocr: await send(ocr) };
    await this.call({ op: 'init', ...binaries, alphabet, layout: fieldLayout });
    step('models loaded');
  }

  /** The preform model alone: the WebAssembly and PaddleOCR are already in the page. */
  private async loadPreform(isCurrent: () => boolean) {
    const started = Date.now();
    await this.start();
    if (this.state.kind === 'failed') throw new Error(this.state.message);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro bundles assets only through require()
    const [corners] = await Asset.loadAsync(require('../../assets/models/preform_corners.onnx'));
    const base64 = await new File(corners.localUri ?? corners.uri).base64();
    if (!isCurrent()) return; // the page restarted meanwhile: another load is on its way
    await this.call({ op: 'initPreform', corners: await this.sendBinary(base64), layout: preformLayout });
    console.log(`[reader] preform model loaded (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  }

  /** Reads a photo of the preform label; it loads the model first if it is not there. */
  async readPreform(photoBase64: string): Promise<Pick<LabelScan, 'isLabelFound' | 'fields' | 'rectifiedImage' | 'totalMs'>> {
    await this.preformModel.request();
    const photo = await this.sendBinary(photoBase64);
    return (await this.call({ op: 'readPreform', photo })) as LabelScan;
  }

  /** Reads a JPEG photo that is already upright (base64 without the data: prefix). */
  async read(photoBase64: string): Promise<LabelScan> {
    await this.start();
    if (this.state.kind === 'failed') throw new Error(this.state.message);
    const photo = await this.sendBinary(photoBase64);
    const result = (await this.call({ op: 'read', photo })) as Omit<LabelScan, 'message'>;
    return { ...result, message: result.isLabelFound ? '' : NOT_FOUND };
  }

  private async sendBinary(base64: string): Promise<string> {
    const id = `b${this.sequence++}`;
    for (let i = 0; i < base64.length; i += CHUNK) {
      const acknowledged = this.wait(id);
      this.inject(`window.zebraReader.chunk(${JSON.stringify(id)}, ${JSON.stringify(base64.slice(i, i + CHUNK))});`);
      await acknowledged;
    }
    return id;
  }

  private call(message: Record<string, unknown>): Promise<unknown> {
    const id = `c${this.sequence++}`;
    const done = this.wait(id);
    this.inject(`window.zebraReader.call(${JSON.stringify(JSON.stringify({ ...message, id }))});`);
    return done;
  }

  private wait(id: string): Promise<unknown> {
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  private inject(script: string) {
    if (!this.webView) throw new Error('El lector no está abierto.');
    this.webView.injectJavaScript(`${script} true;`);
  }
}

export const readerBridge = new ReaderBridge();

/** The hidden WebView that runs the reader. Mount it once, at the root of the app. */
export function ReaderHost() {
  const ref = useRef<PageHandle | null>(null);
  return (
    <View style={{ width: 1, height: 1, position: 'absolute', opacity: 0 }} pointerEvents="none">
      <WebView
        ref={(webView: PageHandle | null) => { ref.current = webView; readerBridge.attach(webView); }}
        originWhitelist={['*']}
        source={{ html: READER_HTML, baseUrl: 'https://localhost/' }}
        onMessage={readerBridge.onMessage}
        onLoadEnd={(): void => { void readerBridge.start(); }}
        onContentProcessDidTerminate={() => { readerBridge.reset(); ref.current?.reload(); }}
        javaScriptEnabled
      />
    </View>
  );
}
