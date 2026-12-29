import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OnDemandModel } from '../src/reader/onDemandModel';

/** A page whose loads end when the test says so. */
function fakePage() {
  const loads: { done: () => void; fail: (e: Error) => void; isCurrent: () => boolean }[] = [];
  const model = new OnDemandModel(isCurrent => new Promise<void>((done, fail) => { loads.push({ done, fail, isCurrent }); }), () => undefined);
  const request = () => { const p = model.request(); p.catch(() => undefined); return p; };
  return { loads, model, request };
}

test('test__pageReady__nobodyAskedForTheModel__shouldNotLoadIt', () => {
  // Arrange
  const page = fakePage();

  // Act
  page.model.pageReady();

  // Assert
  assert.equal(page.loads.length, 0);
});

test('test__request__twice__shouldLoadOnce', () => {
  // Arrange
  const page = fakePage();

  // Act
  page.request();
  page.request();

  // Assert
  assert.equal(page.loads.length, 1);
});

test('test__request__loadEnds__shouldBeReady', async () => {
  // Arrange
  const page = fakePage();
  const requested = page.request();

  // Act
  page.loads[0].done();
  await requested;

  // Assert
  assert.equal(page.model.getState().kind, 'ready');
});

test('test__request__afterAFailure__shouldTryAgain', async () => {
  // Arrange
  const page = fakePage();
  const requested = page.request();
  page.loads[0].fail(new Error('x'));
  await requested.catch(() => undefined);

  // Act
  page.request();

  // Assert
  assert.equal(page.loads.length, 2);
});

test('test__pageReady__afterIosRestartedThePage__shouldLoadAgain', async () => {
  // Arrange
  const page = fakePage();
  const requested = page.request();
  page.loads[0].done();
  await requested;
  page.model.pageLost();

  // Act
  page.model.pageReady();

  // Assert
  assert.equal(page.loads.length, 2);
});

test('test__pageLost__whileLoading__shouldRejectWhoWaits', async () => {
  // Arrange
  const page = fakePage();
  const requested = page.request();

  // Act
  page.model.pageLost();

  // Assert
  await assert.rejects(requested, /se reinició/);
});

test('test__pageLost__whileLoading__shouldStopTheOldLoad', () => {
  // Arrange
  const page = fakePage();
  page.request();

  // Act
  page.model.pageLost();

  // Assert
  assert.equal(page.loads[0].isCurrent(), false);
});

test('test__pageReady__pageDiedTwiceWhileLoading__shouldNotLoopForever', () => {
  // Arrange
  const page = fakePage();
  page.request();
  page.model.pageLost();
  page.model.pageReady();
  page.model.pageLost();

  // Act
  page.model.pageReady();

  // Assert
  assert.equal(page.loads.length, 2);
});

test('test__request__pageDiedTwiceWhileLoading__shouldLetTheOperatorRetry', () => {
  // Arrange
  const page = fakePage();
  page.request();
  page.model.pageLost();
  page.model.pageReady();
  page.model.pageLost();

  // Act
  page.request();

  // Assert
  assert.equal(page.model.getState().kind, 'loading');
});
