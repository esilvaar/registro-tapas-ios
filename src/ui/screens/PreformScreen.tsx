import { useEffect, useRef, useState } from 'react';
import { Text, TextInputInstance, View } from 'react-native';
import { INSPECTION_OUT_OF_SPEC, PREFORM_FIELDS, PREFORM_NAMES, PreformField } from '../../domain/fields';
import { isValidPreformField, LocalDates } from '../../domain/fieldFormat';
import { firstPreformProblem } from '../../domain/formValidation';
import { OptionListKey, simulatePreform } from '../../domain/preformSimulator';
import { OptionListStore, Prefs } from '../../data/deviceStorage';
import { optionListsFromJson, preformToJson, Sheet } from '../../data/records';
import { gateway, prefs, queue } from '../../data/services';
import { useApp } from '../AppContext';
import {
  AppButton, AppCard, AppTextField, DropdownField, FormActions, NoticePill, Option, SectionTitle, SegmentedControl, ShiftControl, StatusLine,
} from '../components/controls';
import { DateField, TimeField } from '../components/dateFields';
import { useColors } from '../theme';

/** Preform fields chosen from a list of the "Listas" sheet. */
const OPTION_LIST_OF: Record<string, string> = { [PreformField.FORMAT]: OptionListKey.PREFORMS, [PreformField.RESIN]: OptionListKey.RESINS };
const asOptions = (list: string[]): Option[] => list.map(v => [v, v]);

function placeholderFor(field: string): string {
  if (field === PreformField.RAW_MATERIAL_DATE) return 'dd-mm-aaaa';
  if (field === PreformField.LOT || field === PreformField.FIFO) return 'Vacío si es saldo';
  return '';
}

/** Lists of the "Listas" sheet: the saved ones at once, refreshed from the spreadsheet when it answers. */
function useOptionLists() {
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

/** Preform load: the camera reads the pallet barcode and fills the data; every field stays editable. */
export function PreformScreen() {
  const app = useApp();
  const c = useColors();
  const lists = useOptionLists();
  const [barcode, setBarcode] = useState<{ code: string; type: string } | null>(null);
  const [scanned, setScanned] = useState<Record<string, string>>({});
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loadDate, setLoadDate] = useState(LocalDates.today());
  const [loadTime, setLoadTime] = useState(LocalDates.currentTime());
  const [shift, setShift] = useState(prefs.getString(Prefs.SHIFT));
  const [productFormat, setProductFormat] = useState(prefs.getString(Prefs.PRODUCT_FORMAT));
  const [inspection, setInspection] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const inputs = useRef<Record<string, TextInputInstance | null>>({});

  const resetControls = () => { setInspection(null); setNotes(''); setError(''); setSubmitted(false); };
  const clear = () => { setBarcode(null); setScanned({}); setValues({}); setLoadTime(LocalDates.currentTime()); resetControls(); };

  const onScan = (code: string, type: string) => {
    const data = simulatePreform(code, lists);
    setBarcode({ code, type }); setScanned(data); setValues(data);
    setLoadDate(LocalDates.today()); setLoadTime(LocalDates.currentTime());
    resetControls();
    app.notify('Código leído. Revisa los datos, elige la prueba de inspección y guarda.');
  };

  /** An empty field is not marked until saving is attempted; a badly written one is marked at once. */
  const needsReview = (k: string) => {
    const value = values[k] ?? '';
    return !isValidPreformField(k, value.trim()) && (submitted || value.trim() !== '');
  };

  const save = () => {
    setSubmitted(true);
    const problem = firstPreformProblem({ values, operator: app.operator, shift, productFormat, inspection });
    if (problem) { setError(problem.message); if (problem.field) inputs.current[problem.field]?.focus(); return; }
    const fields = Object.fromEntries(PREFORM_FIELDS.map(k => [k, (values[k] ?? '').trim()]));
    queue.add(Sheet.PREFORM, preformToJson({
      loadDate, loadTime, operator: app.operator.trim(), shift, productFormat, fields,
      quantity: Number(fields[PreformField.QUANTITY]), inspection: inspection ?? '', notes: notes.trim(), barcode: barcode?.code ?? '',
      correctedFields: barcode ? PREFORM_FIELDS.filter(k => fields[k] !== scanned[k]) : [],
    }));
    clear();
    app.scrollToTop();
    app.notify(`Guardado: lote ${fields[PreformField.LOT] || 'sin lote'}, ${fields[PreformField.QUANTITY]} preformas. Escanea el siguiente.`);
  };

  const setValue = (k: string) => (t: string) => setValues(old => ({ ...old, [k]: t }));

  return (
    <View>
      <Text style={{ color: c.muted, fontSize: 14, marginBottom: 12 }}>
        Escanea el código de barras del pallet con la cámara para llenar los datos, o escríbelos a mano.
      </Text>
      <AppButton title="Escanear código" primary
        onPress={() => app.openCamera({ mode: 'scan', title: 'Apunta al código de barras del pallet', onCode: onScan })} />
      <StatusLine text={app.message.text || 'Listo. Escanea el código de barras de la preforma.'} isError={app.message.isError} />
      <AppCard style={{ marginBottom: 24 }}>
        <SectionTitle title="Datos de la preforma" first />
        {barcode && (
          <View style={{ marginTop: 8 }}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>{barcode.code}{barcode.type ? ` · ${barcode.type}` : ''}</Text>
            <NoticePill text="Datos de prueba: aún no se lee el contenido real del código" />
          </View>
        )}
        {PREFORM_FIELDS.map(k => OPTION_LIST_OF[k] ? (
          <DropdownField key={k} label={PREFORM_NAMES[k]} options={asOptions(lists[OPTION_LIST_OF[k]])} value={values[k] ?? ''} onChange={setValue(k)} />
        ) : (
          <AppTextField key={k} label={PREFORM_NAMES[k]} value={values[k] ?? ''} onChange={setValue(k)} needsReview={needsReview(k)}
            numeric={k !== PreformField.RAW_MATERIAL_DATE} placeholder={placeholderFor(k)} registerInput={input => { inputs.current[k] = input; }} />
        ))}
        <SectionTitle title="Carga" />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <DateField label="Fecha de carga" value={loadDate} onChange={setLoadDate} style={{ flex: 1 }} />
          <TimeField label="Hora de carga" value={loadTime} onChange={setLoadTime} style={{ flex: 1 }} />
        </View>
        <DropdownField label="Formato a producir" options={asOptions(lists[OptionListKey.PRODUCT_FORMATS])} value={productFormat}
          onChange={v => { setProductFormat(v); prefs.putString(Prefs.PRODUCT_FORMAT, v); }} />
        <SegmentedControl label="Prueba de inspección" options={asOptions(lists[OptionListKey.INSPECTION])} value={inspection}
          onChange={setInspection} isNegative={v => v.toLowerCase() === INSPECTION_OUT_OF_SPEC.toLowerCase()} />
        <AppTextField label="Observaciones" value={notes} onChange={setNotes} placeholder="Opcional (ej. SALDO)" maxLength={200} />
        <SectionTitle title="Responsable" />
        <DropdownField label="Operador" options={asOptions(lists[OptionListKey.OPERATORS])} value={app.operator.trim()} onChange={app.updateOperator} />
        <ShiftControl value={shift} onChange={s => { setShift(s); prefs.putString(Prefs.SHIFT, s); }} />
        <FormActions error={error} onSave={save}
          onClear={() => { clear(); app.scrollToTop(); app.notify('Formulario limpio. Escanea o escribe los datos del siguiente.'); }} />
      </AppCard>
    </View>
  );
}
