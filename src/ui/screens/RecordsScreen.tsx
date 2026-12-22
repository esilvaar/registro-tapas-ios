import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, Text, View } from 'react-native';
import { SHIFTS } from '../../domain/fields';
import { LocalDates } from '../../domain/fieldFormat';
import { Prefs } from '../../data/deviceStorage';
import {
  CappingRecord, isCappingCompliant, isPreformCompliant, Page, PreformRecord, RecordFilter, Sheet, SheetApiError, SheetKey,
} from '../../data/records';
import { gateway, prefs, queue } from '../../data/services';
import { Notify, useApp } from '../AppContext';
import { AppButton, AppCard, AppTextField, DropdownField, LoadingBar, SegmentedControl, StatusLine } from '../components/controls';
import { DateField } from '../components/dateFields';
import { useColors } from '../theme';

const CAPPING_TAB = 'tapado';
const PREFORM_TAB = 'preforma';
const SEARCH_WAIT_MS = 400;
const thousands = new Intl.NumberFormat('es-CL');

interface ListSource<T> {
  sheet: SheetKey;
  fetch: (filter: RecordFilter, offset: number) => Promise<Page<T>>;
  idOf: (record: T) => string;
}

const errorText = (e: unknown) => (e instanceof SheetApiError ? e.message : 'Error');

/** Listing of one sheet with its filters, paging, void and undo (RecordListViewModel.kt). */
function useRecordList<T>(source: ListSource<T>, notify: Notify) {
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState(LocalDates.daysAgo(6)); // the last 7 days
  const [to, setTo] = useState(LocalDates.today());
  const [shift, setShift] = useState('');
  const [page, setPage] = useState<Page<T>>({ count: 0, items: [] });
  const [loading, setLoading] = useState(false);
  const [lastVoided, setLastVoided] = useState<T | null>(null);
  const generation = useRef(0);
  const { deliveredBatches } = useSyncExternalStore(queue.subscribe, queue.getState);
  const filter = { from, to, shift, query };

  const reload = useCallback(async (f: RecordFilter) => {
    const mine = ++generation.current;
    setLoading(true);
    try {
      const fresh = await source.fetch(f, 0);
      if (mine === generation.current) setPage(fresh);
    } catch (e) {
      if (mine === generation.current) notify(`No se pudieron cargar los registros: ${errorText(e)}`, true);
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }, [source, notify]);

  useEffect(() => {
    const timer = setTimeout(() => void reload({ from, to, shift, query }), query ? SEARCH_WAIT_MS : 0);
    return () => clearTimeout(timer);
  }, [from, to, shift, query, deliveredBatches, reload]);

  const run = (block: () => Promise<void>) => block().catch(e => notify(errorText(e), true));
  return {
    query, setQuery, from, setFrom, to, setTo, shift, setShift, page, loading, lastVoided,
    loadMore: () => run(async () => {
      const next = await source.fetch(filter, page.items.length);
      setPage(old => ({ count: next.count, items: [...old.items, ...next.items] }));
    }),
    voidRecord: (record: T) => run(async () => {
      await gateway.voidRecord(source.sheet, source.idOf(record));
      setLastVoided(record);
      await reload(filter);
    }),
    undoVoid: () => run(async () => {
      if (!lastVoided) return;
      await gateway.restoreRecord(source.sheet, source.idOf(lastVoided));
      setLastVoided(null);
      await reload(filter);
    }),
  };
}

const CAPPING_SOURCE: ListSource<CappingRecord> = { sheet: Sheet.CAPPING, fetch: (f, o) => gateway.listCapping(f, o), idOf: r => r.id };
const PREFORM_SOURCE: ListSource<PreformRecord> = { sheet: Sheet.PREFORM, fetch: (f, o) => gateway.listPreforms(f, o), idOf: r => r.id };

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const c = useColors();
  return (
    <Text style={{ color: c.text, fontSize: 15, marginTop: 2 }}>
      <Text style={{ color: c.muted }}>{label}: </Text><Text style={{ fontWeight: bold ? '700' : '400' }}>{value || '—'}</Text>
    </Text>
  );
}

/** One record as a card: the iPhone screen is too narrow for the table of the Zebra. */
function RecordCard({ highlight, title, children, onVoid }: { highlight: boolean; title: string; children: React.ReactNode; onVoid: () => void }) {
  const c = useColors();
  return (
    <View style={{ borderWidth: 1, borderColor: highlight ? c.danger : c.border, backgroundColor: highlight ? c.dangerSoft : c.surfaceAlt, borderRadius: 12, padding: 12, marginTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: c.text, fontWeight: '700', fontSize: 16 }}>{title}</Text>
        <AppButton title="Anular" small onPress={onVoid} />
      </View>
      {children}
    </View>
  );
}

function ListCard<T>(props: {
  title: string; list: ReturnType<typeof useRecordList<T>>; searchHint: string; summaryExtra: string; url: string;
  undoText: (r: T) => string; renderItem: (r: T) => React.ReactNode;
}) {
  const c = useColors();
  const { list } = props;
  const remaining = list.page.count - list.page.items.length;
  const summary = list.page.count > 0
    ? `${list.page.count} ${list.page.count > 1 ? 'registros' : 'registro'}${props.summaryExtra}.` : 'No hay registros con estos filtros.';
  return (
    <AppCard style={{ marginTop: 8, marginBottom: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: c.text, fontSize: 18, fontWeight: '700' }}>{props.title}</Text>
        <AppButton title="Planilla" small disabled={!props.url} onPress={() => void Linking.openURL(props.url)} />
      </View>
      <AppTextField label="Buscar" value={list.query} onChange={list.setQuery} placeholder={props.searchHint} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <DateField label="Desde" value={list.from} onChange={list.setFrom} allowEmpty style={{ flex: 1 }} />
        <DateField label="Hasta" value={list.to} onChange={list.setTo} allowEmpty style={{ flex: 1 }} />
      </View>
      <DropdownField label="Turno" options={[['', 'Todos'], ...SHIFTS.map(s => [s, s] as [string, string])]} value={list.shift} onChange={list.setShift} />
      {list.loading && <LoadingBar />}
      <Text style={{ color: c.muted, fontSize: 14, marginTop: 12 }}>{summary}</Text>
      {list.lastVoided && (
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 10, marginTop: 10 }}>
          <Text style={{ flex: 1, color: c.text }}>{props.undoText(list.lastVoided)}</Text>
          <AppButton title="Deshacer" small onPress={() => void list.undoVoid()} />
        </View>
      )}
      {list.page.items.map(props.renderItem)}
      {remaining > 0 && <AppButton title={`Ver más (${remaining})`} onPress={() => void list.loadMore()} style={{ marginTop: 12 }} />}
    </AppCard>
  );
}

function CappingRecords({ url }: { url: string }) {
  const app = useApp();
  const list = useRecordList(CAPPING_SOURCE, app.notify);
  const notCompliant = list.page.items.filter(r => !isCappingCompliant(r)).length;
  const ok = (v: boolean) => (v ? 'Sí' : 'No');
  return (
    <ListCard title="Envasado y tapado" list={list} url={url} searchHint="Lote, O/P, caja u operario"
      summaryExtra={notCompliant > 0 ? ` · ${notCompliant} no conforme${notCompliant > 1 ? 's' : ''} en esta página` : ''}
      undoText={r => `Anulaste la caja ${r.box}.`}
      renderItem={r => (
        <RecordCard key={r.id} highlight={!isCappingCompliant(r)} title={`Caja ${r.box} · ${LocalDates.isoToDayMonthYear(r.processDate)} ${r.cappingTime}`}
          onVoid={() => void list.voidRecord(r)}>
          <Line label="Lote" value={r.lot} bold /><Line label="O/P" value={r.order} /><Line label="Elaboración" value={r.productionDate} />
          <Line label="Aroma / Apariencia" value={`${ok(r.isAromaOk)} / ${ok(r.isAppearanceOk)}`} />
          <Line label="Turno" value={r.shift} /><Line label="Operario" value={r.operator} />
        </RecordCard>
      )} />
  );
}

function PreformRecords({ url }: { url: string }) {
  const app = useApp();
  const list = useRecordList(PREFORM_SOURCE, app.notify);
  const outOfSpec = list.page.items.filter(r => !isPreformCompliant(r)).length;
  return (
    <ListCard title="Preforma" list={list} url={url} searchHint="Lote, FIFO, código u operador"
      summaryExtra={outOfSpec > 0 ? ` · ${outOfSpec} fuera de norma en esta página` : ''}
      undoText={r => `Anulaste la carga del lote ${r.lot || 'sin lote'}.`}
      renderItem={r => (
        <RecordCard key={r.id} highlight={!isPreformCompliant(r)} title={`Lote ${r.lot || '—'} · ${LocalDates.isoToDayMonthYear(r.loadDate)} ${r.loadTime}`}
          onVoid={() => void list.voidRecord(r)}>
          <Line label="FIFO" value={r.fifo} /><Line label="Preforma" value={r.preformFormat} /><Line label="Resina" value={r.resin} />
          <Line label="Cantidad" value={r.quantity === null ? '' : thousands.format(r.quantity)} />
          <Line label="Inspección" value={r.inspection} bold={!isPreformCompliant(r)} /><Line label="Formato" value={r.productFormat} />
          <Line label="Turno" value={r.shift} /><Line label="Operador" value={r.operator} />
        </RecordCard>
      )} />
  );
}

/** Query tab: choose which records to see. The data comes from the spreadsheet. */
export function RecordsScreen({ onConfigure }: { onConfigure: () => void }) {
  const app = useApp();
  const [tab, setTab] = useState(prefs.getString(Prefs.RECORDS_TAB) === PREFORM_TAB ? PREFORM_TAB : CAPPING_TAB);
  if (app.connection.kind === 'connecting') return <StatusLine text="Conectando con la planilla…" isError={false} />;
  if (app.connection.kind === 'failed') {
    return (
      <View>
        <StatusLine text={`No se pudo conectar con la planilla: ${app.connection.message}`} isError />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <AppButton title="Reintentar" primary onPress={app.connect} style={{ flex: 1 }} />
          <AppButton title="Configurar" onPress={onConfigure} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }
  const url = app.connection.status.url;
  return (
    <View>
      <SegmentedControl label="Ver registros de" options={[[CAPPING_TAB, 'Envasado y tapado'], [PREFORM_TAB, 'Preforma']]} value={tab}
        onChange={t => { setTab(t); prefs.putString(Prefs.RECORDS_TAB, t); }} />
      <StatusLine text={app.message.text} isError={app.message.isError} />
      {tab === CAPPING_TAB ? <CappingRecords url={url} /> : <PreformRecords url={url} />}
    </View>
  );
}
