import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PreformField } from '../src/domain/fields';
import { extractPreformValue, votePreformValue } from '../src/reader/preformTextProcessing';

// The texts are what the OCR really returned for the photos of the pallets (PreformTextProcessingTest.kt).

test('test__extractPreformValue__description__shouldGiveGramsAndColor', () => {
  // Arrange
  const text = 'CLEAR UV-PREF. 37 GRS. RECICLADA 15%';

  // Act
  const value = extractPreformValue(PreformField.FORMAT, text);

  // Assert
  assert.equal(value, '37 Clear');
});

test('test__extractPreformValue__firstLetterCut__shouldStillGiveTheColor', () => {
  // Arrange
  const text = 'LEARUV-PREF.37GRS.RECICLADA15%';

  // Act
  const value = extractPreformValue(PreformField.FORMAT, text);

  // Assert
  assert.equal(value, '37 Clear');
});

test('test__extractPreformValue__decimalGrams__shouldUseACommaAsTheSheetDoes', () => {
  // Arrange
  const text = 'CLEAR UV-PREF. 19.5 GRS.';

  // Act
  const value = extractPreformValue(PreformField.FORMAT, text);

  // Assert
  assert.equal(value, '19,5 Clear');
});

test('test__extractPreformValue__unknownColor__shouldNotGuess', () => {
  // Arrange
  const text = 'AZUL UV-PREF. 37 GRS.';

  // Act
  const value = extractPreformValue(PreformField.FORMAT, text);

  // Assert
  assert.equal(value, null);
});

test('test__extractPreformValue__resinLine__shouldGiveTheCode', () => {
  // Arrange
  const text = 'RC78 - JADE DES - JADE';

  // Act
  const value = extractPreformValue(PreformField.RESIN, text);

  // Assert
  assert.equal(value, 'RC78');
});

test('test__extractPreformValue__misreadResin__shouldNotGuess', () => {
  // Arrange
  const text = 'RCT8-JADEDES- JADE';

  // Act
  const value = extractPreformValue(PreformField.RESIN, text);

  // Assert
  assert.equal(value, null);
});

test('test__extractPreformValue__orderWithPrefix__shouldGiveTenDigits', () => {
  // Arrange
  const text = '0P007500013887';

  // Act
  const value = extractPreformValue(PreformField.LOT, text);

  // Assert
  assert.equal(value, '7500013887');
});

test('test__extractPreformValue__orderWithExtraDigit__shouldNotGuess', () => {
  // Arrange
  const text = 'OP0075000139327';

  // Act
  const value = extractPreformValue(PreformField.LOT, text);

  // Assert
  assert.equal(value, null);
});

test('test__extractPreformValue__printedDateAndTime__shouldGiveTheDate', () => {
  // Arrange
  const text = '09.12.2026 09:16';

  // Act
  const value = extractPreformValue(PreformField.RAW_MATERIAL_DATE, text);

  // Assert
  assert.equal(value, '09-12-2026');
});

test('test__extractPreformValue__dateWithExtraDigit__shouldNotGuess', () => {
  // Arrange
  const text = '19.12.20126 20:04';

  // Act
  const value = extractPreformValue(PreformField.RAW_MATERIAL_DATE, text);

  // Assert
  assert.equal(value, null);
});

test('test__extractPreformValue__units__shouldGiveTheNumber', () => {
  // Arrange
  const text = '7390';

  // Act
  const value = extractPreformValue(PreformField.QUANTITY, text);

  // Assert
  assert.equal(value, '7390');
});

test('test__extractPreformValue__fieldTitle__shouldNotGiveAQuantity', () => {
  // Arrange
  const text = 'UNIDADES';

  // Act
  const value = extractPreformValue(PreformField.QUANTITY, text);

  // Assert
  assert.equal(value, null);
});

test('test__votePreformValue__twoReadingsAgree__shouldBeConfident', () => {
  // Arrange
  const readings = [{ text: '7390', confidence: 0.9 }, { text: '7390', confidence: 0.6 }, { text: '7300', confidence: 0.9 }];

  // Act
  const vote = votePreformValue(PreformField.QUANTITY, readings);

  // Assert
  assert.deepEqual(vote, { value: '7390', isConfident: true });
});

test('test__votePreformValue__tie__shouldNotBeConfident', () => {
  // Arrange
  const readings = ['7390', '7390', '7300', '7300'].map(text => ({ text, confidence: 0.9 }));

  // Act
  const vote = votePreformValue(PreformField.QUANTITY, readings);

  // Assert
  assert.equal(vote.isConfident, false);
});

test('test__votePreformValue__singleReading__shouldNotBeConfident', () => {
  // Arrange
  const readings = [{ text: '7390', confidence: 0.99 }, { text: 'UNIDADES', confidence: 0.9 }];

  // Act
  const vote = votePreformValue(PreformField.QUANTITY, readings);

  // Assert
  assert.equal(vote.isConfident, false);
});

test('test__votePreformValue__twoUnclearReadings__shouldNotBeConfident', () => {
  // Arrange
  const readings = [{ text: '7390', confidence: 0.5 }, { text: '7390', confidence: 0.4 }];

  // Act
  const vote = votePreformValue(PreformField.QUANTITY, readings);

  // Assert
  assert.equal(vote.isConfident, false);
});

test('test__votePreformValue__nothingValid__shouldLeaveItEmpty', () => {
  // Arrange
  const readings = [{ text: 'UNIDADES', confidence: 0.9 }];

  // Act
  const vote = votePreformValue(PreformField.QUANTITY, readings);

  // Assert
  assert.deepEqual(vote, { value: '', isConfident: false });
});
