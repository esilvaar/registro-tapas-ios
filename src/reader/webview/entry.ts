/**
 * Runs inside the hidden WebView (WKWebView), where WebAssembly exists: Expo Go cannot load native ONNX
 * Runtime, so the reader runs on onnxruntime-web, still on the phone and without a server.
 *
 * Protocol with React Native (readerBridge.ts):
 *  - RN → page: window.zebraReader.chunk(id, base64) appends a piece of a binary; window.zebraReader.call(json)
 *    runs {op: 'init' | 'read' | 'initPreform' | 'readPreform', ...} where binaries are named by the id of their chunks.
 *  - page → RN: ReactNativeWebView.postMessage(JSON) with {type: 'ack' | 'result' | 'error' | 'log', ...}.
 */
import * as ort from 'onnxruntime-web/wasm';
import { LabelReader } from '../labelReader';
import { RgbaImage } from '../imageSampling';
import { PreformLabelEngine } from '../preformLabelEngine';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
    zebraReader: { chunk(id: string, base64: string): void; call(json: string): void };
  }
}

const chunks = new Map<string, Uint8Array[]>();
let reader: LabelReader | null = null;
/** Loaded when the Preforma screen opens, not at start. */
let preformEngine: PreformLabelEngine | null = null;
const SESSION_OPTIONS = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' } as const;

function post(message: Record<string, unknown>) {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Joins and forgets the chunks of one binary. */
function take(id: string): Uint8Array {
  const parts = chunks.get(id) ?? [];
  chunks.delete(id);
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  parts.forEach(p => { out.set(p, offset); offset += p.length; });
  return out;
}

async function init(message: { wasm: string; detector: string; ocr: string; alphabet: string[]; layout: Record<string, number[]> }) {
  ort.env.wasm.wasmBinary = take(message.wasm);
  ort.env.wasm.numThreads = 1; // no SharedArrayBuffer in the WebView
  ort.env.wasm.proxy = false;
  reader = await LabelReader.create(ort as never, take(message.detector), take(message.ocr), message.alphabet, message.layout, SESSION_OPTIONS);
  await reader.warmUp();
  return { classes: reader.classes };
}

/** Adds the preform model; PaddleOCR is the one the cap reader already loaded. */
async function initPreform(message: { corners: string; layout: Record<string, number[]> }) {
  const corners = take(message.corners);
  if (!reader) throw new Error('El lector aún no está listo.');
  if (preformEngine) return;
  const engine = await PreformLabelEngine.create(ort as never, corners, reader.recognizer, message.layout, SESSION_OPTIONS);
  await engine.warmUp();
  preformEngine = engine;
}

async function decodePhoto(bytes: Uint8Array): Promise<RgbaImage> {
  // createImageBitmap respects the EXIF orientation, like the camera preview.
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: 'image/jpeg' }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
  context.drawImage(bitmap, 0, 0);
  const data = context.getImageData(0, 0, bitmap.width, bitmap.height);
  return { data: data.data, width: data.width, height: data.height };
}

async function toJpegDataUrl(image: RgbaImage): Promise<string> {
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
  context.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return 'data:image/jpeg;base64,' + btoa(binary);
}

async function readWith(engine: LabelReader | PreformLabelEngine | null, message: { photo: string }) {
  if (!engine) throw new Error('El lector aún no está listo.');
  const result = await engine.read(await decodePhoto(take(message.photo)));
  const rectified = result.rectifiedImage ? await toJpegDataUrl(result.rectifiedImage) : null;
  return { ...result, rectifiedImage: rectified };
}

const OPERATIONS: Record<string, (message: any) => Promise<unknown>> = {
  init,
  read: message => readWith(reader, message),
  initPreform,
  readPreform: message => readWith(preformEngine, message),
};

/** One operation at a time: both readers share the OCR session, and the memory peaks do not add up. */
let queue: Promise<void> = Promise.resolve();

async function call(json: string) {
  const message = JSON.parse(json) as { id: string; op: string } & any;
  try {
    const value = await OPERATIONS[message.op](message);
    post({ type: 'result', id: message.id, value });
  } catch (e) {
    post({ type: 'error', id: message.id, message: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
  }
}

window.zebraReader = {
  chunk(id, base64) {
    const list = chunks.get(id) ?? [];
    list.push(decodeBase64(base64));
    chunks.set(id, list);
    post({ type: 'ack', id });
  },
  call(json) {
    queue = queue.then(() => call(json));
  },
};
window.addEventListener('error', e => post({ type: 'log', message: String(e.message) }));
window.addEventListener('unhandledrejection', e => post({ type: 'log', message: `unhandled: ${String(e.reason)}` }));
post({ type: 'ready' });
