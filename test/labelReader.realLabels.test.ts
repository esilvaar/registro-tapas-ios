import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import * as jpeg from 'jpeg-js';
import * as ort from 'onnxruntime-node';
import { LabelReader } from '../src/reader/labelReader';
import { RgbaImage } from '../src/reader/imageSampling';

// The same 5 real photos and expected values as LabelReaderRealLabelsTest.kt of the Android app.
const MODELS = join(__dirname, '..', 'assets', 'models');
const YELLOW = {
  codigo: '013032', producto: 'AMARILLA LINERLESS', op: '7500013366',
  lote: '0000882045', fecha: '11-08-2026', caja: '365', cant_caja: '5000',
};
const GATORADE = {
  codigo: '013357', producto: 'GATORADE', op: '7500013442',
  lote: '0000891750', fecha: '04-09-2026', cant_caja: '2835',
};

let reader: LabelReader;

function load(name: string): RgbaImage {
  const decoded = jpeg.decode(readFileSync(join(__dirname, 'labels', `IMG_${name}.jpg`)), { useTArray: true, maxMemoryUsageInMB: 1024 });
  return { data: decoded.data, width: decoded.width, height: decoded.height };
}

async function readValues(photo: string): Promise<Record<string, string>> {
  const result = await reader.read(load(photo));
  return Object.fromEntries(Object.entries(result.fields).map(([k, v]) => [k, v.value]));
}

before(async () => {
  reader = await LabelReader.create(
    ort as never,
    readFileSync(join(MODELS, 'label_detector.onnx')),
    readFileSync(join(MODELS, 'ocr.onnx')),
    JSON.parse(readFileSync(join(MODELS, 'alphabet.json'), 'utf8')),
    JSON.parse(readFileSync(join(MODELS, 'field_layout.json'), 'utf8')),
    { intraOpNumThreads: 4 },
  );
  await reader.warmUp();
});

after(() => undefined);

test('test__create__realModel__shouldReadTheClassNamesFromTheMetadata', () => {
  // Arrange
  const expected = ['etiqueta', 'cant_caja', 'codigo', 'producto', 'op', 'lote', 'fecha', 'caja'];

  // Act
  const classes = reader.classes;

  // Assert
  assert.deepEqual(classes, expected);
});

test('test__read__yellowCapPhoto6844__shouldReadTheSevenFields', async () => {
  // Arrange
  const expected = YELLOW;

  // Act
  const values = await readValues('6844');

  // Assert
  assert.deepEqual(values, expected);
});

test('test__read__yellowCapPhoto6845__shouldReadTheSevenFields', async () => {
  // Arrange
  const expected = YELLOW;

  // Act
  const values = await readValues('6845');

  // Assert
  assert.deepEqual(values, expected);
});

test('test__read__gatoradePhoto6857__shouldReadTheSevenFields', async () => {
  // Arrange
  const expected = { ...GATORADE, caja: '07' };

  // Act
  const values = await readValues('6857');

  // Assert
  assert.deepEqual(values, expected);
});

test('test__read__gatoradePhoto6858__shouldReadTheSevenFields', async () => {
  // Arrange
  const expected = { ...GATORADE, caja: '08' };

  // Act
  const values = await readValues('6858');

  // Assert
  assert.deepEqual(values, expected);
});

test('test__read__gatoradePhoto6859__shouldReadTheSevenFields', async () => {
  // Arrange
  const expected = { ...GATORADE, caja: '08' };

  // Act
  const values = await readValues('6859');

  // Assert
  assert.deepEqual(values, expected);
});
