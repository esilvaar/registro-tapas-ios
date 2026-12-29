import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import * as jpeg from 'jpeg-js';
import * as ort from 'onnxruntime-node';
import { PreformField } from '../src/domain/fields';
import { RgbaImage } from '../src/reader/imageSampling';
import { FieldReading } from '../src/reader/labelReader';
import { isConvex } from '../src/reader/preformCornerDetector';
import { PreformLabelEngine } from '../src/reader/preformLabelEngine';
import { TextRecognizer } from '../src/reader/textRecognizer';

// The same photos and expected values as PreformLabelReaderRealLabelsTest.kt of the Android app.
const MODELS = join(__dirname, '..', 'assets', 'models');
const model = (name: string) => readFileSync(join(MODELS, name));
const json = (name: string) => JSON.parse(model(name).toString('utf8'));

// The photos show real production data, so they are not in the repository (.gitignore).
const needsPhotos = { skip: existsSync(join(__dirname, 'preform_labels')) ? false : 'faltan las fotos de test/preform_labels' };

let engine: PreformLabelEngine;

function load(name: string, folder = 'preform_labels'): RgbaImage {
  const decoded = jpeg.decode(readFileSync(join(__dirname, folder, `${name}.jpg`)), { useTArray: true, maxMemoryUsageInMB: 1024 });
  return { data: decoded.data, width: decoded.width, height: decoded.height };
}

const label = (order: string, date: string, quantity: string) => ({
  [PreformField.FORMAT]: '37 Clear', [PreformField.RAW_MATERIAL_DATE]: date, [PreformField.RESIN]: 'RC78',
  [PreformField.LOT]: order, [PreformField.QUANTITY]: quantity,
});
const valuesOf = (fields: Record<string, FieldReading>) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value]));
const confidentOf = (fields: Record<string, FieldReading>) => Object.keys(fields).filter(k => fields[k].isConfident);

before(async () => {
  const options = { intraOpNumThreads: 4 };
  const recognizer = await TextRecognizer.create(ort as never, model('ocr.onnx'), json('alphabet.json'), options);
  engine = await PreformLabelEngine.create(ort as never, model('preform_corners.onnx'), recognizer, json('preform_layout.json'), options);
  await engine.warmUp();
});

test('test__read__zebraPhoto115208__shouldReadTheFiveFields', needsPhotos, async () => {
  // Arrange
  const expected = label('7500013932', '19-12-2026', '7330');

  // Act
  const { fields } = await engine.read(load('IMG_115208'));

  // Assert
  assert.deepEqual(valuesOf(fields), expected);
});

test('test__read__zebraPhoto154716__shouldReadTheFiveFields', needsPhotos, async () => {
  // Arrange
  const expected = label('7500013887', '09-12-2026', '7390');

  // Act
  const { fields } = await engine.read(load('IMG_154716'));

  // Assert
  assert.deepEqual(valuesOf(fields), expected);
});

test('test__read__iphonePhoto__shouldReadTheFiveFields', needsPhotos, async () => {
  // Arrange
  const expected = label('7500013887', '09-12-2026', '7381');

  // Act
  const { fields } = await engine.read(load('iphone_03'));

  // Assert
  assert.deepEqual(valuesOf(fields), expected);
});

test('test__read__goodPhoto__shouldBeConfidentInEveryField', needsPhotos, async () => {
  // Arrange
  const image = load('IMG_115208');

  // Act
  const { fields } = await engine.read(image);

  // Assert
  assert.equal(confidentOf(fields).length, 5);
});

test('test__read__sidewaysPhotoWithGlare__shouldLeaveTheResinForReview', needsPhotos, async () => {
  // Arrange
  const image = load('IMG_115818');

  // Act
  const { fields } = await engine.read(image);

  // Assert
  assert.equal(fields[PreformField.RESIN].isConfident, false);
});

test('test__read__blankImage__shouldNotFindALabel', async () => {
  // Arrange
  const blank = { data: new Uint8Array(800 * 600 * 4).fill(255), width: 800, height: 600 };

  // Act
  const { isLabelFound } = await engine.read(blank);

  // Assert
  assert.equal(isLabelFound, false);
});

test('test__read__capLabel__shouldNotBeTakenForAPreform', async () => {
  // Arrange
  const image = load('IMG_6844', 'labels');

  // Act
  const { isLabelFound } = await engine.read(image);

  // Assert
  assert.equal(isLabelFound, false);
});

test('test__isConvex__cornersThatCross__shouldReject', () => {
  // Arrange
  const corners = { x: [0, 1, 0, 1], y: [0, 0, 1, 1] };

  // Act
  const convex = isConvex(corners);

  // Assert
  assert.equal(convex, false);
});
