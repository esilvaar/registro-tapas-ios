import { ReactElement, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, Linking, StyleSheet, Text, View } from 'react-native';
import { SHIFTS } from '../../domain/fields';
import { LocalDates } from '../../domain/fieldFormat';
import { Prefs } from '../../data/deviceStorage';
import {
  CappingRecord, isCappingCompliant, isPreformCompliant, Page, PreformRecord, RecordFilter, Sheet, SheetApiError, SheetKey,
} from '../../data/records';
import { gateway, prefs, queue } from '../../data/services';
import { useSheet, useUi } from '../AppContext';
import { AppButton, AppCard, AppTextField, CurrentStatus, DropdownField, LoadingBar, SegmentedControl, StatusLine } from '../components/controls';
import { DateField } from '../components/dateFields';
import { QueueBanner } from '../Navigation';
import { PageHeader, ScreenScroll } from '../ScreenLayout';
import { notify } from '../statusMessage';
import { Palette, useThemedStyles } from '../theme';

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
function useRecordList<T>(source: ListSource<T>) {
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState(LocalDates.daysAgo(6)); // the last 7 days
  const [to, setTo] = useState(LocalDates.today());
  const [shift, setShift] = useState('');
  const [page, setPage] = useState<Page<T>>({ count: 0, items: [] });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [lastVoided, setLastVoided] = useState<T | null>(null);
  const generation = useRef(0);
  const fetchingMore = useRef(false);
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
  }, [source]);

  useEffect(() => {
    const timer = setTimeout(() => void reload({ from, to, shift, query }), query ? SEARCH_WAIT_MS : 0);
    return () => clearTimeout(timer);
  }, [from, to, shift, query, deliveredBatches, reload]);

  const run = (block: () => Promise<void>) => block().catch(e => notify(errorText(e), true));
  return {
    query, setQuery, from, setFrom, to, setTo, shift, setShift, lastVoided,
    page, loading, loadingMore,
    /** Next page, when the list reaches its end. Ignored while a load runs or when everything is shown. */
    loadMore: () => {
      if (fetchingMore.current || loading || page.items.length >= page.count) return;
      const mine = generation.current;
      fetchingMore.current = true;
      setLoadingMore(true);
      void run(async () => {
        const next = await source.fetch(filter, page.items.length);
        // A change of filters while it loaded makes this page stale.
        if (mine === generation.current) setPage(old => ({ count: next.count, items: [...old.items, ...next.items] }));
      }).finally(() => { fetchingMore.current = false; setLoadingMore(false); });
    },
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


const makeStyles = (c: Palette) => StyleSheet.create({
  list: { padding: 16, paddingTop: 20, paddingBottom: 32 },
  line: { color: c.text, fontSize: 15, marginTop: 2 },
  lineLabel: { color: c.muted },
  card: { borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, borderRadius: 12, padding: 12, marginTop: 10 },
  cardHighlight: { borderColor: c.danger, backgroundColor: c.dangerSoft },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  cardTitle: { flex: 1, color: c.text, fontWeight: '700', fontSize: 16 },
  listTitleRow: { flexDirection: 'row', alignItems: 'center' },
  listTitle: { flex: 1, color: c.text, fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  summary: { color: c.muted, fontSize: 14, marginTop: 12 },
  undo: { flexDirection: 'row', alignItems: 'center', backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 10, marginTop: 10 },
  undoText: { flex: 1, color: c.text },
  footer: { color: c.muted, fontSize: 13, textAlign: 'center', marginTop: 14 },
});

function Line({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  const s = useThemedStyles(makeStyles);
  return (
    <Text style={s.line}>
      <Text style={s.lineLabel}>{label}: </Text><Text style={{ fontWeight: bold ? '700' : '400' }}>{value || '—'}</Text>
    </Text>
  );
}

/** One record as a card: the iPhone screen is too narrow for the table of the Zebra. */
function RecordCard({ highlight, title, children, onVoid }: { highlight: boolean; title: string; children: React.ReactNode; onVoid: () => void }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={[s.card, highlight && s.cardHighlight]}>
      <View style={s.cardHeader}>
        <Text style={s.cardTitle}>{title}</Text>
        <AppButton title="Anular" small onPress={onVoid} />
      </View>
      {children}
    </View>
  );
}

/**
 * One sheet as a virtualized list: only the cards near the screen are drawn, and the next page loads
 * by itself near the end. The filters and the screen header scroll with the list ([top]).
 */
function RecordList<T>(props: {
  top: ReactElement; title: string; list: ReturnType<typeof useRecordList<T>>; idOf: (r: T) => string; searchHint: string;
  summaryExtra: string; url: string; undoText: (r: T) => string; renderItem: (r: T) => ReactElement;
}) {
  const s = useThemedStyles(makeStyles);
  const { list } = props;
  const remaining = list.page.count - list.page.items.length;
  const summary = list.page.count > 0
    ? `${list.page.count} ${list.page.count > 1 ? 'registros' : 'registro'}${props.summaryExtra}.` : 'No hay registros con estos filtros.';
  const header = (
    <View>
      {props.top}
      <AppCard style={{ marginTop: 8 }}>
        <View style={s.listTitleRow}>
          <Text style={s.listTitle}>{props.title}</Text>
          <AppButton title="Planilla" small disabled={!props.url} onPress={() => void Linking.openURL(props.url)} />
        </View>
        <AppTextField label="Buscar" value={list.query} onChange={list.setQuery} placeholder={props.searchHint} />
        <View style={s.row}>
          <DateField label="Desde" value={list.from} onChange={list.setFrom} allowEmpty style={{ flex: 1 }} />
          <DateField label="Hasta" value={list.to} onChange={list.setTo} allowEmpty style={{ flex: 1 }} />
        </View>
        <DropdownField label="Turno" options={[['', 'Todos'], ...SHIFTS.map(v => [v, v] as [string, string])]} value={list.shift} onChange={list.setShift} />
        {list.loading && <LoadingBar />}
        <Text style={s.summary}>{summary}</Text>
        {list.lastVoided && (
          <View style={s.undo}>
            <Text style={s.undoText}>{props.undoText(list.lastVoided)}</Text>
            <AppButton title="Deshacer" small onPress={() => void list.undoVoid()} />
          </View>
        )}
      </AppCard>
    </View>
  );
  return (
    <FlatList
      data={list.page.items}
      keyExtractor={props.idOf}
      renderItem={({ item }) => props.renderItem(item)}
      ListHeaderComponent={header}
      ListFooterComponent={list.loadingMore ? <LoadingBar />
        : remaining > 0 ? <Text style={s.footer}>{`Desliza para ver ${remaining} más`}</Text> : undefined}
      onEndReached={list.loadMore}
      onEndReachedThreshold={0.5}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={s.list}
    />
  );
}

const ok = (v: boolean) => (v ? 'Sí' : 'No');

function CappingRecords({ url, top }: { url: string; top: ReactElement }) {
  const list = useRecordList(CAPPING_SOURCE);
  const notCompliant = list.page.items.filter(r => !isCappingCompliant(r)).length;
  return (
    <RecordList top={top} title="Envasado y tapado" list={list} idOf={CAPPING_SOURCE.idOf} url={url} searchHint="Lote, O/P, caja u operario"
      summaryExtra={notCompliant > 0 ? ` · ${notCompliant} no conforme${notCompliant > 1 ? 's' : ''} entre los cargados` : ''}
      undoText={r => `Anulaste la caja ${r.box}.`}
      renderItem={r => (
        <RecordCard highlight={!isCappingCompliant(r)} title={`Caja ${r.box} · ${LocalDates.isoToDayMonthYear(r.processDate)} ${r.cappingTime}`}
          onVoid={() => void list.voidRecord(r)}>
          <Line label="Lote" value={r.lot} bold /><Line label="O/P" value={r.order} /><Line label="Elaboración" value={r.productionDate} />
          <Line label="Aroma / Apariencia" value={`${ok(r.isAromaOk)} / ${ok(r.isAppearanceOk)}`} />
          <Line label="Turno" value={r.shift} /><Line label="Operario" value={r.operator} />
        </RecordCard>
      )} />
  );
}

function PreformRecords({ url, top }: { url: string; top: ReactElement }) {
  const list = useRecordList(PREFORM_SOURCE);
  const outOfSpec = list.page.items.filter(r => !isPreformCompliant(r)).length;
  return (
    <RecordList top={top} title="Preforma" list={list} idOf={PREFORM_SOURCE.idOf} url={url} searchHint="Lote, FIFO, código u operador"
      summaryExtra={outOfSpec > 0 ? ` · ${outOfSpec} fuera de norma entre los cargados` : ''}
      undoText={r => `Anulaste la carga del lote ${r.lot || 'sin lote'}.`}
      renderItem={r => (
        <RecordCard highlight={!isPreformCompliant(r)} title={`Lote ${r.lot || '—'} · ${LocalDates.isoToDayMonthYear(r.loadDate)} ${r.loadTime}`}
          onVoid={() => void list.voidRecord(r)}>
          <Line label="FIFO" value={r.fifo} /><Line label="Preforma" value={r.preformFormat} /><Line label="Resina" value={r.resin} />
          <Line label="Cantidad" value={r.quantity === null ? '' : thousands.format(r.quantity)} />
          <Line label="Inspección" value={r.inspection} bold={!isPreformCompliant(r)} /><Line label="Formato" value={r.productFormat} />
          <Line label="Turno" value={r.shift} /><Line label="Operador" value={r.operator} />
        </RecordCard>
      )} />
  );
}

const TITLE = 'Registros';

/** Query tab: choose which records to see. The data comes from the spreadsheet. */
export function RecordsScreen() {
  const sheet = useSheet();
  const ui = useUi();
  const [tab, setTab] = useState(() => (prefs.getString(Prefs.RECORDS_TAB) === PREFORM_TAB ? PREFORM_TAB : CAPPING_TAB));
  if (sheet.connection.kind === 'connecting') {
    return <ScreenScroll title={TITLE}><StatusLine text="Conectando con la planilla…" isError={false} /></ScreenScroll>;
  }
  if (sheet.connection.kind === 'failed') {
    return (
      <ScreenScroll title={TITLE}>
        <StatusLine text={`No se pudo conectar con la planilla: ${sheet.connection.message}`} isError />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <AppButton title="Reintentar" primary onPress={sheet.connect} style={{ flex: 1 }} />
          <AppButton title="Configurar" onPress={ui.openSheetDialog} style={{ flex: 1 }} />
        </View>
      </ScreenScroll>
    );
  }
  const url = sheet.connection.status.url;
  const top = (
    <View>
      <PageHeader title={TITLE} />
      <QueueBanner />
      <SegmentedControl label="Ver registros de" options={[[CAPPING_TAB, 'Envasado y tapado'], [PREFORM_TAB, 'Preforma']]} value={tab}
        onChange={t => { setTab(t); prefs.putString(Prefs.RECORDS_TAB, t); }} />
      <CurrentStatus />
    </View>
  );
  return tab === CAPPING_TAB ? <CappingRecords url={url} top={top} /> : <PreformRecords url={url} top={top} />;
}
