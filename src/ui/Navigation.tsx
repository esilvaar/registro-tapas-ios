import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gateway, queue } from '../data/services';
import { useApp } from './AppContext';
import { useColors } from './theme';

/** Sections of the app, in menu and bottom bar order (the same as the Android app). */
export const SCREENS = {
  HOME: { title: 'Inicio', short: 'Inicio', icon: '⌂', description: '' },
  PACKAGING: { title: 'Envasado y Tapado', short: 'Envasado', icon: '◉', description: 'Registro de envasado y tapado: tapa usada, hora, aroma, apariencia y turno.' },
  PREFORM: { title: 'Preforma', short: 'Preforma', icon: '▥', description: 'Carga de preformas: escanea el código del pallet, revisa y registra.' },
  RECORDS: { title: 'Registros', short: 'Registros', icon: '☰', description: 'Consulta lo registrado en Envasado y Tapado y en Preforma.' },
} as const;
export type Screen = keyof typeof SCREENS;

export function TopBar({ onHome, onOperator, onSheet }: { onHome: () => void; onOperator: () => void; onSheet: () => void }) {
  const c = useColors();
  const app = useApp();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.surface, paddingTop: insets.top, borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
        <Pressable onPress={onHome} style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} accessibilityRole="button">
          <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: c.onPrimary, fontWeight: '800' }}>◎</Text>
          </View>
          <Text numberOfLines={1} style={{ marginLeft: 10, color: c.text, fontWeight: '700', fontSize: 17 }}>Registros CCU Temuco</Text>
        </Pressable>
        <Pressable onPress={onOperator} accessibilityRole="button" accessibilityLabel={app.operator ? `Operario: ${app.operator}. Cambiar` : 'Indicar operario'}
          style={{ maxWidth: 140, minHeight: 38, borderRadius: 99, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt, paddingHorizontal: 12, justifyContent: 'center' }}>
          <Text numberOfLines={1} style={{ color: c.text, fontWeight: '600' }}>👤 {app.operator.trim() || 'Operario'}</Text>
        </Pressable>
        <Pressable onPress={onSheet} accessibilityRole="button" accessibilityLabel="Planilla" style={{ padding: 6 }}>
          <Text style={{ fontSize: 20, color: c.muted }}>⚙︎</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function BottomNavigation({ current, onNavigate }: { current: Screen; onNavigate: (s: Screen) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border, paddingBottom: insets.bottom }}>
      {(Object.keys(SCREENS) as Screen[]).map(screen => {
        const selected = screen === current;
        const tint = selected ? c.primary : c.muted;
        return (
          <Pressable key={screen} onPress={() => onNavigate(screen)} accessibilityRole="tab" accessibilityState={{ selected }}
            style={{ flex: 1, height: 60, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ borderRadius: 99, paddingHorizontal: 14, backgroundColor: selected ? c.primarySoft : 'transparent' }}>
              <Text style={{ fontSize: 20, color: tint }}>{SCREENS[screen].icon}</Text>
            </View>
            <Text style={{ fontSize: 11, fontWeight: '600', color: tint }}>{SCREENS[screen].short}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function HomeMenu({ onNavigate }: { onNavigate: (s: Screen) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: 12 }}>
      {(Object.keys(SCREENS) as Screen[]).filter(s => s !== 'HOME').map(screen => (
        <Pressable key={screen} onPress={() => onNavigate(screen)} accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', padding: 18, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
          <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 24, color: c.primary }}>{SCREENS[screen].icon}</Text>
          </View>
          <View style={{ flex: 1, paddingHorizontal: 14 }}>
            <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{SCREENS[screen].title}</Text>
            <Text style={{ color: c.muted, fontSize: 14, marginTop: 2 }}>{SCREENS[screen].description}</Text>
          </View>
          <Text style={{ color: c.muted, fontSize: 20 }}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

const QUEUE_NOTICE_DELAY_MS = 8000;

/** "1 registro por enviar", "3 registros por enviar · enviando…". */
export function queueNoticeText(pending: number, isSending: boolean): string {
  return `${pending} ${pending > 1 ? 'registros' : 'registro'} por enviar${isSending ? ' · enviando…' : ''}`;
}

/** Records saved on the phone that have not reached the spreadsheet yet (only if late or failing). */
export function QueueBanner({ onConfigure }: { onConfigure: () => void }) {
  const c = useColors();
  const state = useSyncExternalStore(queue.subscribe, queue.getState);
  const pending = state.pendingCount > 0;
  // The notice shows for one situation (pending + error) after its wait; a new situation waits again.
  const situation = `${pending}|${state.lastError}`;
  const [revealed, setRevealed] = useState('');
  const visible = revealed === situation;
  useEffect(() => {
    if (!pending) return;
    const late = state.lastError === null && gateway.isReady;
    const timer = setTimeout(() => setRevealed(situation), late ? QUEUE_NOTICE_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [pending, state.lastError, situation]);
  if (!pending || !visible) return null;
  const action = !gateway.isReady ? ['Configurar', onConfigure] as const
    : !state.isSending ? ['Enviar ahora', () => void queue.retryNow()] as const : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.warningBackground, borderRadius: 10, padding: 10, marginBottom: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.warningText, fontWeight: '600' }}>{queueNoticeText(state.pendingCount, state.isSending)}</Text>
        {state.lastError && <Text style={{ color: c.warningText, fontSize: 13 }}>{state.lastError}</Text>}
      </View>
      {action && (
        <Pressable onPress={action[1]} style={{ padding: 6 }}>
          <Text style={{ color: c.warningText, fontWeight: '700' }}>{action[0]}</Text>
        </Pressable>
      )}
    </View>
  );
}
