import { ReactNode, useEffect, useRef, useState } from 'react';
import { TextInputInstance, View } from 'react-native';
import { INSPECTION_OUT_OF_SPEC, PREFORM_FIELDS, PREFORM_NAMES, PreformField } from '../../domain/fields';
import { LocalDates } from '../../domain/fieldFormat';
import { firstPreformProblem } from '../../domain/formValidation';
import { OptionListKey, optionListOf, OptionLists } from '../../domain/optionLists';
import {
  barcodeMessage, EMPTY_ENTRY, isAnotherPallet, labelMessage, needsReview, optionNotice, withBarcode, withLabel, withValue,
} from '../../domain/preformEntry';
import { OptionListStore, Prefs } from '../../data/deviceStorage';
import { optionListsFromJson, preformToJson, Sheet } from '../../data/records';
import { gateway, prefs, queue } from '../../data/services';
import { PREFORM_LABEL_HEIGHT } from '../../reader/preformLabelEngine';
import type { PreformLabelReading } from '../../reader/preformLabelReader';
import { useOperator } from '../AppContext';
import {
  AppCard, AppTextField, DropdownField, FormActions, Option, RequiredChoice, SectionTitle, ShiftControl,
} from '../components/controls';
import { DateField, TimeField } from '../components/dateFields';
import { useScrollToTop } from '../ScreenLayout';
import { notify } from '../statusMessage';

// The form of the Preforma screen. What it knows about the pallet is in domain/preformEntry.ts.

const asOptions = (list: string[]): Option[] => list.map(v => [v, v]);

function placeholderFor(field: string): string {
  if (field === PreformField.RAW_MATERIAL_DATE) return 'dd-mm-aaaa';
  if (field === PreformField.LOT || field === PreformField.FIFO) return 'Vacío si es saldo';
  return '';
}

/** Lists of the "Listas" sheet: the saved ones at once, refreshed from the spreadsheet when it answers. */
export function useOptionLists(): OptionLists {
  const [store] = useState(() => new OptionListStore(prefs));
  const [lists, setLists] = useState(() => store.load());
  useEffect(() => {
    gateway.optionLists().then(
      fresh => { store.save(fresh); setLists(optionListsFromJson(fresh)); },
      e => console.info('Option lists not refreshed; the saved ones stay', e),
    );
  }, [store]);
  return lists;
}

export type PreformFormState = ReturnType<typeof usePreformForm>;

export function usePreformForm(lists: OptionLists) {
  const { operator, updateOperator } = useOperator();
  const scrollToTop = useScrollToTop();
  const [entry, setEntry] = useState(EMPTY_ENTRY);
  /** Straightened label of the last photo, as a data URL. */
  const [labelImage, setLabelImage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loadDate, setLoadDate] = useState(LocalDates.today());
  const [loadTime, setLoadTime] = useState(LocalDates.currentTime());
  const [shift, setShiftState] = useState(() => prefs.getString(Prefs.SHIFT));
  const [productFormat, setProductFormatState] = useState(() => prefs.getString(Prefs.PRODUCT_FORMAT));
  const [inspection, setInspection] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const inputs = useRef<Record<string, TextInputInstance | null>>({});
  const { values } = entry;

  /** Leaves the form ready for the next pallet (date, shift, format and operator are kept). */
  const clear = () => {
    setEntry(EMPTY_ENTRY); setLabelImage(null); setLoadTime(LocalDates.currentTime());
    setInspection(null); setNotes(''); setError(''); setSubmitted(false);
  };
  const stampLoad = () => { setLoadDate(LocalDates.today()); setLoadTime(LocalDates.currentTime()); };

  /** The code only adds itself, unless it is the one of another pallet. */
  const applyBarcode = (code: string, symbology: string) => {
    if (isAnotherPallet(entry, code)) clear();
    setEntry(withBarcode(entry, code, symbology));
    stampLoad();
    notify(barcodeMessage(entry, code));
  };

  const applyLabel = (reading: PreformLabelReading) => {
    const next = withLabel(entry, reading.fields, lists);
    setEntry(next);
    setLabelImage(reading.rectifiedImage);
    setError('');
    stampLoad();
    notify(labelMessage(next, reading.totalMs));
  };

  const save = () => {
    setSubmitted(true);
    const problem = firstPreformProblem({ values, operator, shift, productFormat, inspection });
    if (problem) { setError(problem.message); if (problem.field) inputs.current[problem.field]?.focus(); return; }
    const fields = Object.fromEntries(PREFORM_FIELDS.map(k => [k, (values[k] ?? '').trim()]));
    queue.add(Sheet.PREFORM, preformToJson({
      loadDate, loadTime, operator: operator.trim(), shift, productFormat, fields,
      quantity: Number(fields[PreformField.QUANTITY]), inspection: inspection ?? '', notes: notes.trim(), barcode: entry.barcode,
    }));
    clear();
    scrollToTop();
    notify(`Guardado: lote ${fields[PreformField.LOT] || 'sin lote'}, ${fields[PreformField.QUANTITY]} preformas. Sigue con el siguiente.`);
  };

  return {
    lists, entry, labelImage, submitted, loadDate, loadTime, shift, productFormat, inspection, notes, error, inputs, operator,
    setValue: (k: string) => (t: string) => setEntry(old => withValue(old, k, t)),
    setLoadDate, setLoadTime, setInspection, setNotes, updateOperator,
    setShift: (v: string) => { setShiftState(v); prefs.putString(Prefs.SHIFT, v); },
    setProductFormat: (v: string) => { setProductFormatState(v); prefs.putString(Prefs.PRODUCT_FORMAT, v); },
    needsReview: (k: string) => needsReview(entry, k, submitted),
    applyBarcode, applyLabel, clear, save, scrollToTop,
  };
}

/** The card with every preform field. [children] goes at its top (what was read: barcode and label). */
export function PreformFormCard({ form, children, busy, onClear }: { form: PreformFormState; children?: ReactNode; busy: boolean; onClear: () => void }) {
  const { lists, entry, labelImage } = form;
  const cropOf = (k: string) => (labelImage && entry.readings?.[k]
    ? { image: labelImage, box: entry.readings[k].box, imageHeight: PREFORM_LABEL_HEIGHT } : null);
  return (
    <AppCard style={{ marginBottom: 24 }}>
      <SectionTitle title="Datos de la preforma" first />
      {children}
      {PREFORM_FIELDS.map(k => optionListOf(k) ? (
        <DropdownField key={k} label={PREFORM_NAMES[k]} options={asOptions(lists[optionListOf(k) ?? ''])} value={entry.values[k] ?? ''}
          onChange={form.setValue(k)} needsReview={form.needsReview(k)} notice={optionNotice(entry, k)} />
      ) : (
        <AppTextField key={k} label={PREFORM_NAMES[k]} value={entry.values[k] ?? ''} onChange={form.setValue(k)} needsReview={form.needsReview(k)} crop={cropOf(k)}
          numeric={k !== PreformField.RAW_MATERIAL_DATE} placeholder={placeholderFor(k)} registerInput={input => { form.inputs.current[k] = input; }} />
      ))}
      <SectionTitle title="Carga" />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <DateField label="Fecha de carga" value={form.loadDate} onChange={form.setLoadDate} style={{ flex: 1 }} />
        <TimeField label="Hora de carga" value={form.loadTime} onChange={form.setLoadTime} style={{ flex: 1 }} />
      </View>
      <DropdownField label="Formato a producir" options={asOptions(lists[OptionListKey.PRODUCT_FORMATS])} value={form.productFormat}
        onChange={form.setProductFormat} />
      <RequiredChoice label="Prueba de inspección" options={asOptions(lists[OptionListKey.INSPECTION])} value={form.inspection} isMissing={form.submitted}
        onChange={form.setInspection} isNegative={v => v.toLowerCase() === INSPECTION_OUT_OF_SPEC.toLowerCase()} />
      <AppTextField label="Observaciones" value={form.notes} onChange={form.setNotes} placeholder="Opcional (ej. SALDO)" maxLength={200} />
      <SectionTitle title="Responsable" />
      <DropdownField label="Operador" options={asOptions(lists[OptionListKey.OPERATORS])} value={form.operator.trim()} onChange={form.updateOperator} />
      <ShiftControl value={form.shift} onChange={form.setShift} isMissing={form.submitted} />
      <FormActions error={form.error} onSave={form.save} onClear={onClear} enabled={!busy} />
    </AppCard>
  );
}
