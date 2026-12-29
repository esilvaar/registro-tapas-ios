import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Text, TextInputInstance, View } from 'react-native';
import { CAPPING_FIELDS, CAPPING_NAMES, LabelField } from '../../domain/fields';
import { isValidLabelField, LocalDates } from '../../domain/fieldFormat';
import { firstCappingProblem } from '../../domain/formValidation';
import { Prefs } from '../../data/deviceStorage';
import { CappingRecord, cappingFromJson, cappingToJson, Sheet } from '../../data/records';
import { findDuplicate, prefs, queue } from '../../data/services';
import { LabelScan, readerBridge } from '../../reader/readerBridge';
import { useOperator } from '../AppContext';
import {
  AppCard, AppTextField, CurrentStatus, ErrorNotice, FormActions, SectionTitle, ShiftControl, YesNoControl,
} from '../components/controls';
import { PhotoSourceButton } from '../components/photos';
import { ReadingProgress } from '../components/ReadingProgress';
import { useScrollToTop } from '../ScreenLayout';
import { notify } from '../statusMessage';
import { DateField, TimeField } from '../components/dateFields';
import { useColors } from '../theme';

const emptyValues = () => Object.fromEntries(CAPPING_FIELDS.map(k => [k, ''])) as Record<string, string>;
const DUPLICATE_CHECK_DELAY_MS = 300;

/** "Reconocida en 2,1 s. Revisa 1 campo marcado y completa el control." */
function scanMessage(scan: LabelScan): string {
  const toReview = CAPPING_FIELDS.filter(k => scan.fields[k] && !scan.fields[k].isConfident).length;
  const seconds = (scan.totalMs / 1000).toFixed(1).replace('.', ',');
  if (toReview === 0) return `Reconocida en ${seconds} s. Completa el control y guarda.`;
  return `Reconocida en ${seconds} s. Revisa ${toReview} ${toReview > 1 ? 'campos marcados' : 'campo marcado'} y completa el control.`;
}

/** Notice if that box of that lot was already registered (spreadsheet or phone queue). */
function useDuplicate(lot: string, box: string): CappingRecord | null {
  // The answer is kept with the lot and box it is for, so a changed field never shows an old notice.
  const [found, setFound] = useState<{ key: string; record: CappingRecord | null }>({ key: '', record: null });
  const key = `${lot}|${box}`;
  useEffect(() => {
    if (!isValidLabelField(LabelField.LOT, lot) || !isValidLabelField(LabelField.BOX, box)) return;
    let active = true;
    const timer = setTimeout(() => {
      findDuplicate(Sheet.CAPPING, lot, box).then(
        record => { if (active) setFound({ key, record: record ? cappingFromJson(record) : null }); },
        e => console.warn('Duplicate check failed', e),
      );
    }, DUPLICATE_CHECK_DELAY_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [lot, box, key]);
  return found.key === key ? found.record : null;
}

/**
 * Packaging and capping record. The form is always visible: "Reconocer" only fills O/P, lot,
 * production date and box; the operator completes the rest.
 */
export function PackagingScreen() {
  const { operator, updateOperator } = useOperator();
  const scrollToTop = useScrollToTop();
  const c = useColors();
  const reader = useSyncExternalStore(readerBridge.subscribe, readerBridge.getState);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<LabelScan | null>(null);
  const [values, setValues] = useState(emptyValues);
  const [processDate, setProcessDate] = useState(LocalDates.today());
  const [cappingTime, setCappingTime] = useState(LocalDates.currentTime());
  const [shift, setShift] = useState(prefs.getString(Prefs.SHIFT));
  const [aroma, setAroma] = useState<boolean | null>(null);
  const [appearance, setAppearance] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const inputs = useRef<Record<string, TextInputInstance | null>>({});
  const duplicate = useDuplicate(values[LabelField.LOT].trim(), values[LabelField.BOX].trim());

  const clear = () => {
    setScan(null); setValues(emptyValues()); setAroma(null); setAppearance(null); setError('');
    setCappingTime(LocalDates.currentTime());
  };

  const readPhoto = async (base64: string) => {
    setBusy(true); setError('');
    notify('');
    try {
      const result = await readerBridge.read(base64);
      if (!result.isLabelFound) { notify(result.message, true); return; }
      setScan(result);
      setValues(Object.fromEntries(CAPPING_FIELDS.map(k => [k, result.fields[k]?.value ?? ''])));
      setCappingTime(LocalDates.currentTime());
      notify(scanMessage(result));
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Error al leer', true);
    } finally {
      setBusy(false);
    }
  };

  /** An empty field is not an error yet; it is marked if the text does not fit or if the reader doubted it. */
  const needsReview = (k: string) => {
    const value = values[k];
    if (!scan && value === '') return false;
    const reading = scan?.fields[k];
    return !isValidLabelField(k, value.trim()) || (!!reading && !reading.isConfident && value === reading.value);
  };

  const save = () => {
    const form = { labelValues: values, processDate, cappingTime, isAromaOk: aroma, isAppearanceOk: appearance, shift, operator };
    const problem = firstCappingProblem(form);
    if (problem) { setError(problem.message); if (problem.field) inputs.current[problem.field]?.focus(); return; }
    const v = Object.fromEntries(CAPPING_FIELDS.map(k => [k, values[k].trim()]));
    const draft = {
      processDate, cappingTime, order: v[LabelField.ORDER], lot: v[LabelField.LOT], productionDate: v[LabelField.DATE], box: v[LabelField.BOX],
      isAromaOk: aroma === true, isAppearanceOk: appearance === true, shift, operator: operator.trim(),
    };
    queue.add(Sheet.CAPPING, cappingToJson(draft));
    clear();
    scrollToTop();
    const compliance = draft.isAromaOk && draft.isAppearanceOk ? '' : ' Quedó marcado como NO conforme.';
    notify(`Registrado: caja ${draft.box}, lote ${draft.lot} a las ${draft.cappingTime}.${compliance}`);
  };

  return (
    <View>
      <PhotoSourceButton title="Reconocer etiqueta" disabled={busy} onPhoto={b => void readPhoto(b)} />
      {busy ? <ReadingProgress isReaderLoading={reader.kind === 'loading'} /> : <CurrentStatus />}
      <AppCard style={{ marginBottom: 24 }}>
        {scan?.rectifiedImage && (
          <Image source={{ uri: scan.rectifiedImage }} style={{ width: '100%', aspectRatio: 1000 / 960, borderRadius: 10, marginBottom: 16 }} />
        )}
        <SectionTitle title="Datos de la tapa" first />
        {!scan && <Text style={{ color: c.muted, fontSize: 14, marginTop: 6 }}>Usa <Text style={{ fontWeight: '700' }}>Reconocer etiqueta</Text> para llenarlos con una foto (cámara o galería), o escríbelos.</Text>}
        {CAPPING_FIELDS.map(k => (
          <AppTextField key={k} label={CAPPING_NAMES[k]} value={values[k]} onChange={t => setValues(old => ({ ...old, [k]: t }))}
            needsReview={needsReview(k)} numeric={k !== LabelField.DATE} placeholder={k === LabelField.DATE ? 'dd-mm-aaaa' : ''}
            crop={scan?.rectifiedImage && scan.fields[k] ? { image: scan.rectifiedImage, box: scan.fields[k].box } : null}
            registerInput={input => { inputs.current[k] = input; }} />
        ))}
        {duplicate && (
          <ErrorNotice text={`Esta caja de este lote ya se registró el ${LocalDates.isoToDayMonthYear(duplicate.processDate)} a las ${duplicate.cappingTime} (turno ${duplicate.shift}, ${duplicate.operator}).`} />
        )}
        <SectionTitle title="Proceso" />
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <DateField label="Fecha del proceso" value={processDate} onChange={setProcessDate} style={{ flex: 1 }} />
          <TimeField label="Hora del tapado" value={cappingTime} onChange={setCappingTime} style={{ flex: 1 }} />
        </View>
        <SectionTitle title="Control de la tapa" />
        <YesNoControl label="Aroma" value={aroma} onChange={setAroma} isMissing={error !== ''} />
        <YesNoControl label="Apariencia" value={appearance} onChange={setAppearance} isMissing={error !== ''} />
        <SectionTitle title="Responsable" />
        <ShiftControl value={shift} onChange={s => { setShift(s); prefs.putString(Prefs.SHIFT, s); }} isMissing={error !== ''} />
        <AppTextField label="Operario" value={operator} onChange={updateOperator} placeholder="Nombre" maxLength={80} />
        <FormActions error={error} onSave={save} onClear={() => { clear(); notify('Formulario limpio.'); }} enabled={!busy} />
      </AppCard>
    </View>
  );
}
