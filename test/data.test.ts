import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AppsScriptClient, parseResponse, RecordUploader } from '../src/data/appsScriptClient';
import { Json, preformToJson, SaveResult, Sheet, SheetApiError } from '../src/data/records';
import { isTrustedRedirect, isWebAppUrl, parseQr } from '../src/data/sheetUrlPolicy';
import { QueueItem, QueueStorage, SubmissionQueue } from '../src/data/submissionQueue';
import { isValidDate } from '../src/domain/fieldFormat';
import { firstCappingProblem } from '../src/domain/formValidation';

const WEB_APP = 'https://script.google.com/macros/s/abc/exec';

class MemoryStorage implements QueueStorage {
  saved: QueueItem[] = [];
  constructor(private readonly initial: QueueItem[] = []) {}
  async load() { return this.initial; }
  async save(items: QueueItem[]) { this.saved = items; }
}

class FakeUploader implements RecordUploader {
  isReady = true;
  calls = 0;
  sheets: string[] = [];
  constructor(private readonly answer: (records: Json[]) => SaveResult | Error) {}
  async save(sheet: string, records: Json[]): Promise<SaveResult> {
    this.calls++;
    this.sheets.push(sheet);
    const result = this.answer(records);
    if (result instanceof Error) throw result;
    return result;
  }
}

const acceptAll = (records: Json[]) => ({ saved: new Set(records.map(r => String(r.id))), rejected: {} });

function makeQueue(uploader: RecordUploader, storage = new MemoryStorage()) {
  let n = 0;
  return new SubmissionQueue({ storage, uploader, newId: () => `id-${n++}`, now: () => 'T', sleep: () => new Promise(() => undefined) });
}

test('test__isWebAppUrl__appsScriptExecUrl__shouldAccept', () => {
  // Arrange
  const url = WEB_APP;

  // Act
  const accepted = isWebAppUrl(url);

  // Assert
  assert.equal(accepted, true);
});

test('test__isWebAppUrl__otherHost__shouldReject', () => {
  // Arrange
  const url = 'https://script.google.com.evil.example/macros/s/abc/exec';

  // Act
  const accepted = isWebAppUrl(url);

  // Assert
  assert.equal(accepted, false);
});

test('test__isWebAppUrl__userInfoBeforeHost__shouldReject', () => {
  // Arrange
  const url = 'https://evil@script.google.com/macros/s/abc/exec';

  // Act
  const accepted = isWebAppUrl(url);

  // Assert
  assert.equal(accepted, false);
});

test('test__isTrustedRedirect__googleUserContent__shouldAccept', () => {
  // Arrange
  const url = 'https://script.googleusercontent.com/macros/echo?x=1';

  // Act
  const trusted = isTrustedRedirect(url);

  // Assert
  assert.equal(trusted, true);
});

test('test__parseQr__urlAndKeyWithPipe__shouldReturnBoth', () => {
  // Arrange
  const text = `${WEB_APP}|secreto`;

  // Act
  const parsed = parseQr(text);

  // Assert
  assert.deepEqual(parsed, { url: WEB_APP, key: 'secreto' });
});

test('test__isValidDate__thirtyFirstOfFebruary__shouldReject', () => {
  // Arrange
  const text = '31-02-2026';

  // Act
  const valid = isValidDate(text);

  // Assert
  assert.equal(valid, false);
});

test('test__firstCappingProblem__badLot__shouldPointToTheLot', () => {
  // Arrange
  const form = {
    labelValues: { op: '7500013366', lote: '123', fecha: '11-08-2026', caja: '365' },
    processDate: '2026-12-22', cappingTime: '10:00', isAromaOk: true, isAppearanceOk: true, shift: 'A', operator: 'Ana',
  };

  // Act
  const problem = firstCappingProblem(form);

  // Assert
  assert.equal(problem?.field, 'lote');
});

test('test__parseResponse__htmlPage__shouldExplainThePublishing', () => {
  // Arrange
  const body = '<html><body>Sign in</body></html>';

  // Act
  const act = () => parseResponse(200, body);

  // Assert
  assert.throws(act, (e: unknown) => e instanceof SheetApiError && e.message.includes('Cualquier usuario'));
});

test('test__parseResponse__okFalse__shouldThrowTheSheetMessage', () => {
  // Arrange
  const body = JSON.stringify({ ok: false, error: 'Clave incorrecta' });

  // Act
  const act = () => parseResponse(200, body);

  // Assert
  assert.throws(act, /Clave incorrecta/);
});

test('test__sendPendingOnce__acceptedRecords__shouldEmptyTheQueue', async () => {
  // Arrange
  const storage = new MemoryStorage();
  const queue = makeQueue(new FakeUploader(acceptAll), storage);
  await queue.enqueue('tapado', { id: 'a', lote: '1', caja: '2' });

  // Act
  await queue.sendPendingOnce();

  // Assert
  assert.equal(queue.getState().pendingCount, 0);
});

test('test__sendPendingOnce__networkError__shouldKeepTheRecords', async () => {
  // Arrange
  const queue = makeQueue(new FakeUploader(() => new SheetApiError('No hay conexión con la planilla.')));
  await queue.enqueue('tapado', { id: 'a', lote: '1', caja: '2' });

  // Act
  await queue.sendPendingOnce().catch(() => undefined);

  // Assert
  assert.equal(queue.getState().pendingCount, 1);
});

test('test__sendPendingOnce__rejectedRecord__shouldDropItAndReportWhy', async () => {
  // Arrange
  const queue = makeQueue(new FakeUploader(() => ({ saved: new Set(), rejected: { a: 'lote inválido' } })));
  await queue.enqueue('tapado', { id: 'a', lote: '1', caja: '2' });

  // Act
  await queue.sendPendingOnce();

  // Assert
  assert.equal(queue.getState().lastError, 'Un registro fue rechazado: lote inválido');
});

test('test__add__newRecord__shouldStampIdAndTime', () => {
  // Arrange
  const queue = makeQueue(new FakeUploader(acceptAll));

  // Act
  const record = queue.add('tapado', { lote: '1' });

  // Assert
  assert.deepEqual(record, { lote: '1', id: 'id-0', registrado: 'T' });
});

test('test__findLatest__twoQueuedBoxes__shouldReturnTheMatchingOne', async () => {
  // Arrange
  const queue = makeQueue(new FakeUploader(acceptAll));
  await queue.enqueue('tapado', { id: 'a', lote: '1', caja: '2' });
  await queue.enqueue('tapado', { id: 'b', lote: '1', caja: '3' });

  // Act
  const found = await queue.findLatest('tapado', '1', '3');

  // Assert
  assert.equal(found?.id, 'b');
});

test('test__constructor__savedQueue__shouldCountThePendingRecords', async () => {
  // Arrange
  const storage = new MemoryStorage([{ hoja: 'tapado', registro: { id: 'x' } }]);
  const queue = makeQueue(new FakeUploader(acceptAll), storage);

  // Act
  await queue.findLatest('tapado', '', '');

  // Assert
  assert.equal(queue.getState().pendingCount, 1);
});

test('test__sendPendingOnce__recordQueuedAsPreformula__shouldSendItToPreforma', async () => {
  // Arrange
  const storage = new MemoryStorage([{ hoja: 'preformula', registro: { id: 'old', lote: '7500013887' } }]);
  const uploader = new FakeUploader(acceptAll);
  const queue = makeQueue(uploader, storage);

  // Act
  await queue.sendPendingOnce();

  // Assert
  assert.deepEqual(uploader.sheets, ['preforma']);
});

test('test__sendPendingOnce__recordQueuedAsPreformula__shouldKeepItsIdAndData', async () => {
  // Arrange
  const storage = new MemoryStorage([{ hoja: 'preformula', registro: { id: 'old', lote: '7500013887' } }]);
  let sent: Json[] = [];
  const queue = makeQueue(new FakeUploader(records => { sent = records; return acceptAll(records); }), storage);

  // Act
  await queue.sendPendingOnce();

  // Assert
  assert.deepEqual(sent, [{ id: 'old', lote: '7500013887' }]);
});

test('test__sendPendingOnce__preformulaWithoutConnection__shouldStayInTheQueue', async () => {
  // Arrange
  const storage = new MemoryStorage([{ hoja: 'preformula', registro: { id: 'old', lote: '7500013887' } }]);
  const queue = makeQueue(new FakeUploader(() => new SheetApiError('No hay conexión con la planilla.')), storage);

  // Act
  await queue.sendPendingOnce().catch(() => undefined);

  // Assert
  assert.equal(queue.getState().pendingCount, 1);
});

test('test__sendPendingOnce__oldAndNewPreformRecords__shouldGoInOneBatch', async () => {
  // Arrange
  const storage = new MemoryStorage([{ hoja: 'preformula', registro: { id: 'old', lote: '7500013887' } }]);
  const uploader = new FakeUploader(acceptAll);
  const queue = makeQueue(uploader, storage);
  await queue.enqueue(Sheet.PREFORM, { id: 'new' });

  // Act
  await queue.sendPendingOnce();

  // Assert
  assert.equal(uploader.calls, 1);
});

test('test__preformToJson__completeDraft__shouldOnlySendTheColumnsOfVersion4', () => {
  // Arrange
  const draft = {
    loadDate: '2026-12-29', loadTime: '10:00', operator: 'Ana', shift: 'A', productFormat: 'Pera',
    fields: { formato_preforma: '37 Clear', fecha_mp: '', resina: 'Jade RC78', fifo: '', lote: '', cantidad: '7390' },
    quantity: 7390, inspection: 'Dentro', notes: '', barcode: '1',
  };

  // Act
  const keys = Object.keys(preformToJson(draft)).sort();

  // Assert
  assert.deepEqual(keys, ['cantidad', 'codigo_barras', 'fecha_carga', 'fecha_mp', 'fifo', 'formato_preforma', 'formato_producir',
    'hora_carga', 'inspeccion', 'lote', 'observaciones', 'operador', 'resina', 'turno']);
});

test('test__listPreforms__version4__shouldAskForTheSheetPreforma', async () => {
  // Arrange
  let asked = '';
  const client = new AppsScriptClient(() => ({ url: WEB_APP, key: 'k' }), async url => {
    asked = url;
    return new Response(JSON.stringify({ ok: true, count: 0, results: [] }));
  });

  // Act
  await client.listPreforms({ from: '', to: '', shift: '', query: '' });

  // Assert
  assert.equal(new URL(asked).searchParams.get('hoja'), 'preforma');
});
