import { ReactNode, useEffect, useRef, useState } from 'react';
import { TextInputInstance, View } from 'react-native';
import { INSPECTION_OUT_OF_SPEC, PREFORM_FIELDS, PREFORM_NAMES, PreformField } from '../../domain/fields';
import { isValidPreformField, LocalDates } from '../../domain/fieldFormat';
import { firstPreformProblem } from '../../domain/formValidation';
import { OptionListKey, OptionLists } from '../../domain/preformSimulator';
import { OptionListStore, Prefs } from '../../data/deviceStorage';
import { optionListsFromJson, preformToJson, Sheet } from '../../data/records';
import { gateway, prefs, queue } from '../../data/services';
import { useOperator } from '../AppContext';
import {
  AppCard, AppTextField, DropdownField, FormActions, Option, SectionTitle, SegmentedControl, ShiftControl,
} from '../components/controls';
import { DateField, TimeField } from '../components/dateFields';
import { useScrollToTop } from '../ScreenLayout';
import { notify } from '../statusMessage';

// The preform form, shared by "Preforma" (pallet barcode) and "Preforma por etiqueta" (label photo).
// Both save the same record in the same sheet.

/** Preform fields chosen from a list of the "Listas" sheet. */
const OPTION_LIST_OF: Record<string, string> = { [PreformField.FORMAT]: OptionListKey.PREFORMS, [PreformField.RESIN]: OptionListKey.RESINS };
export const asOptions = (list: string[]): Option[] => list.map(v => [v, v]);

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

/** Where the data of the form came from, if it was read and not typed. */
export interface PreformReading {
  values: Record<string, string>;
  /** Pallet barcode; empty when the data came from a label photo. */
  barcode: string;
  /** Fields the reader doubted: marked "Revisar" while the operator does not change them. */
  doubtful?: string[];
}

export type PreformFormState = ReturnType<typeof usePreformForm>;

export function usePreformForm(lists: OptionLists) {
  const { operator, updateOperator } = useOperator();
  const scrollToTop = useScrollToTop();
  const [reading, setReading] = useState<PreformReading | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loadDate, setLoadDate] = useState(LocalDates.today());
  const [loadTime, setLoadTime] = useState(LocalDates.currentTime());
  const [shift, setShiftState] = useState(() => prefs.getString(Prefs.SHIFT));
  const [productFormat, setProductFormatState] = useState(() => prefs.getString(Prefs.PRODUCT_FORMAT));
  const [inspection, setInspection] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const inputs = useRef<Record<string, TextInputInstance | null>>({});

  const resetControls = () => { setInspection(null); setNotes(''); setError(''); setSubmitted(false); };
  const clear = () => { setReading(null); setValues({}); setLoadTime(LocalDates.currentTime()); resetControls(); };

  /** Puts the data that was read in the form; every field stays editable. */
  const fill = (next: PreformReading) => {
    setReading(next); setValues(next.values);
    setLoadDate(LocalDates.today()); setLoadTime(LocalDates.currentTime());
    resetControls();
  };

  /** An empty field is not marked until saving is attempted; a badly written or doubtful one is marked at once. */
  const needsReview = (k: string) => {
    const value = values[k] ?? '';
    const invalid = !isValidPreformField(k, value.trim()) && (submitted || value.trim() !== '');
    const doubtful = !!reading?.doubtful?.includes(k) && value === reading.values[k];
    return invalid || doubtful;
  };

  const save = () => {
    setSubmitted(true);
    const problem = firstPreformProblem({ values, operator, shift, productFormat, inspection });
    if (problem) { setError(problem.message); if (problem.field) inputs.current[problem.field]?.focus(); return; }
    const fields = Object.fromEntries(PREFORM_FIELDS.map(k => [k, (values[k] ?? '').trim()]));
    queue.add(Sheet.PREFORM, preformToJson({
      loadDate, loadTime, operator: operator.trim(), shift, productFormat, fields,
      quantity: Number(fields[PreformField.QUANTITY]), inspection: inspection ?? '', notes: notes.trim(), barcode: reading?.barcode ?? '',
      correctedFields: reading ? PREFORM_FIELDS.filter(k => fields[k] !== (reading.values[k] ?? '')) : [],
    }));
    clear();
    scrollToTop();
    notify(`Guardado: lote ${fields[PreformField.LOT] || 'sin lote'}, ${fields[PreformField.QUANTITY]} preformas. Sigue con el siguiente.`);
  };

  return {
    lists, reading, values, loadDate, loadTime, shift, productFormat, inspection, notes, error, inputs, operator,
    setValue: (k: string) => (t: string) => setValues(old => ({ ...old, [k]: t })),
    setLoadDate, setLoadTime, setInspection, setNotes, updateOperator,
    setShift: (v: string) => { setShiftState(v); prefs.putString(Prefs.SHIFT, v); },
    setProductFormat: (v: string) => { setProductFormatState(v); prefs.putString(Prefs.PRODUCT_FORMAT, v); },
    needsReview, fill, clear, save, scrollToTop,
  };
}

/** The card with every preform field. [children] goes at its top (what was read: barcode, photo…). */
export function PreformFormCard({ form, children, clearedMessage }: { form: PreformFormState; children?: ReactNode; clearedMessage: string }) {
  const { lists, values } = form;
  return (
    <AppCard style={{ marginBottom: 24 }}>
      <SectionTitle title="Datos de la preforma" first />
      {children}
      {PREFORM_FIELDS.map(k => OPTION_LIST_OF[k] ? (
        <DropdownField key={k} label={PREFORM_NAMES[k]} options={asOptions(lists[OPTION_LIST_OF[k]])} value={values[k] ?? ''} onChange={form.setValue(k)} />
      ) : (
        <AppTextField key={k} label={PREFORM_NAMES[k]} value={values[k] ?? ''} onChange={form.setValue(k)} needsReview={form.needsReview(k)}
          numeric={k !== PreformField.RAW_MATERIAL_DATE} placeholder={placeholderFor(k)} registerInput={input => { form.inputs.current[k] = input; }} />
      ))}
      <SectionTitle title="Carga" />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <DateField label="Fecha de carga" value={form.loadDate} onChange={form.setLoadDate} style={{ flex: 1 }} />
        <TimeField label="Hora de carga" value={form.loadTime} onChange={form.setLoadTime} style={{ flex: 1 }} />
      </View>
      <DropdownField label="Formato a producir" options={asOptions(lists[OptionListKey.PRODUCT_FORMATS])} value={form.productFormat}
        onChange={form.setProductFormat} />
      <SegmentedControl label="Prueba de inspección" options={asOptions(lists[OptionListKey.INSPECTION])} value={form.inspection}
        onChange={form.setInspection} isNegative={v => v.toLowerCase() === INSPECTION_OUT_OF_SPEC.toLowerCase()} />
      <AppTextField label="Observaciones" value={form.notes} onChange={form.setNotes} placeholder="Opcional (ej. SALDO)" maxLength={200} />
      <SectionTitle title="Responsable" />
      <DropdownField label="Operador" options={asOptions(lists[OptionListKey.OPERATORS])} value={form.operator.trim()} onChange={form.updateOperator} />
      <ShiftControl value={form.shift} onChange={form.setShift} />
      <FormActions error={form.error} onSave={form.save}
        onClear={() => { form.clear(); form.scrollToTop(); notify(clearedMessage); }} />
    </AppCard>
  );
}
