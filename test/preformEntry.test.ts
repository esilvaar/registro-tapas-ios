import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PreformField } from '../src/domain/fields';
import { matchOption, OptionListKey } from '../src/domain/optionLists';
import {
  barcodeMessage, EMPTY_ENTRY, labelMessage, needsReview, optionNotice, withBarcode, withLabel, withValue,
} from '../src/domain/preformEntry';

// Options of the "Listas" sheet and what the form does with the photo and the barcode (PreformOptionsTest.kt, PreformViewModelTest.kt).

const LISTS = { [OptionListKey.PREFORMS]: ['17 Clear', '37 Clear'], [OptionListKey.RESINS]: ['Jade RC82', 'Jade RC78'] };
const reading = (value: string, isConfident = true) => ({ value, isConfident, box: [0, 0, 1, 1] });
const LABEL = {
  [PreformField.FORMAT]: reading('37 Clear'), [PreformField.RAW_MATERIAL_DATE]: reading('09-12-2026'),
  [PreformField.RESIN]: reading('RC78'), [PreformField.LOT]: reading('7500013887'), [PreformField.QUANTITY]: reading('7390'),
};

test('test__matchOption__resinCode__shouldFindTheOptionThatEndsWithIt', () => {
  // Arrange
  const lists = { [OptionListKey.RESINS]: ['Jade RC82', 'Jade RC78'] };

  // Act
  const option = matchOption(PreformField.RESIN, 'RC78', lists);

  // Assert
  assert.equal(option, 'Jade RC78');
});

test('test__matchOption__resinNotInTheList__shouldBeNull', () => {
  // Arrange
  const lists = { [OptionListKey.RESINS]: ['Jade RC82', '-------'] };

  // Act
  const option = matchOption(PreformField.RESIN, 'RC78', lists);

  // Assert
  assert.equal(option, null);
});

test('test__matchOption__formatWrittenWithOtherCase__shouldFindIt', () => {
  // Arrange
  const lists = { [OptionListKey.PREFORMS]: ['17 Clear', '37 CLEAR'] };

  // Act
  const option = matchOption(PreformField.FORMAT, '37 Clear', lists);

  // Assert
  assert.equal(option, '37 CLEAR');
});

test('test__matchOption__formatNotInTheList__shouldBeNull', () => {
  // Arrange
  const lists = { [OptionListKey.PREFORMS]: ['17 Clear', '19,5 Clear'] };

  // Act
  const option = matchOption(PreformField.FORMAT, '37 Clear', lists);

  // Assert
  assert.equal(option, null);
});

test('test__matchOption__formatThatOnlyEndsTheSame__shouldBeNull', () => {
  // Arrange
  const lists = { [OptionListKey.PREFORMS]: ['137 Clear'] };

  // Act
  const option = matchOption(PreformField.FORMAT, '37 Clear', lists);

  // Assert
  assert.equal(option, null);
});

test('test__withLabel__palletLabel__shouldFillTheFormWithTheOptionsOfTheLists', () => {
  // Arrange
  const entry = EMPTY_ENTRY;

  // Act
  const { values } = withLabel(entry, LABEL, LISTS);

  // Assert
  assert.deepEqual(values, { formato_preforma: '37 Clear', fecha_mp: '09-12-2026', resina: 'Jade RC78', lote: '7500013887', cantidad: '7390' });
});

test('test__withLabel__fifoWritten__shouldKeepIt', () => {
  // Arrange
  const entry = withValue(EMPTY_ENTRY, PreformField.FIFO, '12');

  // Act
  const { values } = withLabel(entry, LABEL, LISTS);

  // Assert
  assert.equal(values[PreformField.FIFO], '12');
});

test('test__withLabel__codeAlreadyScanned__shouldKeepIt', () => {
  // Arrange
  const entry = withBarcode(EMPTY_ENTRY, '111', 'code128');

  // Act
  const { barcode } = withLabel(entry, LABEL, LISTS);

  // Assert
  assert.equal(barcode, '111');
});

test('test__withLabel__formatNotInTheList__shouldLeaveItEmpty', () => {
  // Arrange
  const lists = { ...LISTS, [OptionListKey.PREFORMS]: ['17 Clear'] };

  // Act
  const { values } = withLabel(EMPTY_ENTRY, LABEL, lists);

  // Assert
  assert.equal(values[PreformField.FORMAT], '');
});

test('test__withBarcode__afterTheLabel__shouldKeepItsValues', () => {
  // Arrange
  const labelled = withLabel(EMPTY_ENTRY, LABEL, LISTS);

  // Act
  const { values } = withBarcode(labelled, '111', 'code128');

  // Assert
  assert.deepEqual(values, labelled.values);
});

test('test__withBarcode__noLabelRead__shouldNotInventValues', () => {
  // Arrange
  const entry = EMPTY_ENTRY;

  // Act
  const { values } = withBarcode(entry, '111', 'code128');

  // Assert
  assert.deepEqual(values, {});
});

test('test__withBarcode__sameCodeAgain__shouldKeepTheValues', () => {
  // Arrange
  const entry = withBarcode(withLabel(EMPTY_ENTRY, LABEL, LISTS), '111', 'code128');

  // Act
  const { values } = withBarcode(entry, '111', 'code128');

  // Assert
  assert.deepEqual(values, entry.values);
});

test('test__withBarcode__anotherPallet__shouldStartTheFormAgain', () => {
  // Arrange
  const entry = withLabel(withBarcode(EMPTY_ENTRY, '111', 'code128'), LABEL, LISTS);

  // Act
  const next = withBarcode(entry, '222', 'code128');

  // Assert
  assert.deepEqual(next, { ...EMPTY_ENTRY, barcode: '222', symbology: 'code128' });
});

test('test__barcodeMessage__anotherPallet__shouldWarn', () => {
  // Arrange
  const entry = withBarcode(EMPTY_ENTRY, '111', 'code128');

  // Act
  const message = barcodeMessage(entry, '222');

  // Assert
  assert.match(message, /^Es otro pallet/);
});

test('test__optionNotice__formatNotInTheList__shouldSayWhatTheLabelSays', () => {
  // Arrange
  const entry = withLabel(EMPTY_ENTRY, LABEL, { ...LISTS, [OptionListKey.PREFORMS]: ['17 Clear'] });

  // Act
  const notice = optionNotice(entry, PreformField.FORMAT);

  // Assert
  assert.equal(notice, 'La etiqueta dice 37 Clear: agrégalo a la hoja Listas');
});

test('test__optionNotice__optionChosen__shouldDisappear', () => {
  // Arrange
  const entry = withLabel(EMPTY_ENTRY, LABEL, { ...LISTS, [OptionListKey.PREFORMS]: ['17 Clear'] });

  // Act
  const notice = optionNotice(withValue(entry, PreformField.FORMAT, '17 Clear'), PreformField.FORMAT);

  // Assert
  assert.equal(notice, null);
});

test('test__needsReview__doubtedResin__shouldMarkIt', () => {
  // Arrange
  const entry = withLabel(EMPTY_ENTRY, { ...LABEL, [PreformField.RESIN]: reading('RC78', false) }, LISTS);

  // Act
  const marked = needsReview(entry, PreformField.RESIN, false);

  // Assert
  assert.equal(marked, true);
});

test('test__needsReview__doubtedResinChanged__shouldNotMarkIt', () => {
  // Arrange
  const entry = withLabel(EMPTY_ENTRY, { ...LABEL, [PreformField.RESIN]: reading('RC78', false) }, LISTS);

  // Act
  const marked = needsReview(withValue(entry, PreformField.RESIN, 'Jade RC82'), PreformField.RESIN, false);

  // Assert
  assert.equal(marked, false);
});

test('test__needsReview__confidentField__shouldNotMarkIt', () => {
  // Arrange
  const labelled = withLabel(EMPTY_ENTRY, LABEL, LISTS);

  // Act
  const marked = needsReview(labelled, PreformField.LOT, false);

  // Assert
  assert.equal(marked, false);
});

test('test__needsReview__emptyFieldBeforeSaving__shouldNotMarkIt', () => {
  // Arrange
  const entry = EMPTY_ENTRY;

  // Act
  const marked = needsReview(entry, PreformField.QUANTITY, false);

  // Assert
  assert.equal(marked, false);
});

test('test__needsReview__emptyQuantityAfterSaving__shouldMarkIt', () => {
  // Arrange
  const entry = EMPTY_ENTRY;

  // Act
  const marked = needsReview(entry, PreformField.QUANTITY, true);

  // Assert
  assert.equal(marked, true);
});

test('test__labelMessage__oneDoubtedField__shouldCountIt', () => {
  // Arrange
  const entry = withLabel(EMPTY_ENTRY, { ...LABEL, [PreformField.RESIN]: reading('') }, LISTS);

  // Act
  const message = labelMessage(entry, 2100);

  // Assert
  assert.equal(message, 'Reconocida en 2,1 s. Revisa 1 campo marcado.');
});
