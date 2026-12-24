import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Href, useRouter } from 'expo-router';
import { ComponentProps, useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { gateway, queue } from '../data/services';
import { useOperator, useUi } from './AppContext';
import { Palette, useColors, useThemedStyles } from './theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Sections of the app, in menu and tab bar order. The keys are the route files in src/app/(tabs)/. */
export const SCREENS = {
  index: { title: 'Inicio', short: 'Inicio', icon: 'home-outline', href: '/', description: '' },
  envasado: {
    title: 'Envasado y Tapado', short: 'Envasado', icon: 'package-variant-closed', href: '/envasado',
    description: 'Registro de envasado y tapado: tapa usada, hora, aroma, apariencia y turno.',
  },
  preforma: {
    title: 'Preforma', short: 'Preforma', icon: 'barcode-scan', href: '/preforma',
    description: 'Carga de preformas: escanea el código del pallet, revisa y registra.',
  },
  'preforma-etiqueta': {
    title: 'Preforma por etiqueta', short: 'Pref. IA', icon: 'tag-text-outline', href: '/preforma-etiqueta',
    description: 'Carga de preformas leyendo la etiqueta del pallet con una foto (modelo de IA en preparación).',
  },
  registros: {
    title: 'Registros', short: 'Registros', icon: 'format-list-bulleted', href: '/registros',
    description: 'Consulta lo registrado en Envasado y Tapado y en Preforma.',
  },
} as const satisfies Record<string, { title: string; short: string; icon: IconName; href: Href; description: string }>;

export type ScreenName = keyof typeof SCREENS;
export const SCREEN_ORDER = Object.keys(SCREENS) as ScreenName[];

const makeStyles = (c: Palette) => StyleSheet.create({
  topBar: { backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border },
  topRow: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  logo: { width: 32, height: 32, borderRadius: 9, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' },
  brandText: { marginLeft: 10, color: c.text, fontWeight: '700', fontSize: 17 },
  operator: {
    maxWidth: 150, minHeight: 38, borderRadius: 99, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceAlt,
    paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  operatorText: { color: c.text, fontWeight: '600', flexShrink: 1 },
  iconButton: { padding: 6 },
  menuItem: { flexDirection: 'row', alignItems: 'center', padding: 18, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  menuIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  menuBody: { flex: 1, paddingHorizontal: 14 },
  menuTitle: { color: c.text, fontSize: 18, fontWeight: '700' },
  menuDescription: { color: c.muted, fontSize: 14, marginTop: 2 },
  banner: { flexDirection: 'row', alignItems: 'center', backgroundColor: c.warningBackground, borderRadius: 10, padding: 10, marginBottom: 12 },
  bannerTitle: { color: c.warningText, fontWeight: '600' },
  bannerText: { color: c.warningText, fontSize: 13 },
  bannerAction: { color: c.warningText, fontWeight: '700' },
});

export function TopBar() {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  const { operator } = useOperator();
  const ui = useUi();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.topBar, { paddingTop: insets.top }]}>
      <View style={s.topRow}>
        <Pressable onPress={() => router.navigate('/')} style={s.brand} accessibilityRole="button" accessibilityLabel="Ir a Inicio">
          <View style={s.logo}>
            <MaterialCommunityIcons name="clipboard-check-outline" size={20} color={c.onPrimary} />
          </View>
          <Text numberOfLines={1} style={s.brandText}>Registros CCU Temuco</Text>
        </Pressable>
        <Pressable onPress={ui.openOperatorDialog} accessibilityRole="button" accessibilityLabel={operator ? `Operario: ${operator}. Cambiar` : 'Indicar operario'} style={s.operator}>
          <MaterialCommunityIcons name="account-circle-outline" size={18} color={c.muted} />
          <Text numberOfLines={1} style={s.operatorText}>{operator.trim() || 'Operario'}</Text>
        </Pressable>
        <Pressable onPress={ui.openSheetDialog} accessibilityRole="button" accessibilityLabel="Planilla" style={s.iconButton} hitSlop={8}>
          <MaterialCommunityIcons name="cog-outline" size={22} color={c.muted} />
        </Pressable>
      </View>
    </View>
  );
}

export function HomeMenu() {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  const router = useRouter();
  return (
    <View style={{ gap: 12 }}>
      {SCREEN_ORDER.filter(name => name !== 'index').map(name => (
        <Pressable key={name} onPress={() => router.navigate(SCREENS[name].href)} accessibilityRole="button" style={s.menuItem}>
          <View style={s.menuIcon}>
            <MaterialCommunityIcons name={SCREENS[name].icon} size={26} color={c.primary} />
          </View>
          <View style={s.menuBody}>
            <Text style={s.menuTitle}>{SCREENS[name].title}</Text>
            <Text style={s.menuDescription}>{SCREENS[name].description}</Text>
          </View>
          <MaterialCommunityIcons name="chevron-right" size={22} color={c.muted} />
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
export function QueueBanner() {
  const s = useThemedStyles(makeStyles);
  const ui = useUi();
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
  const action = !gateway.isReady ? ['Configurar', ui.openSheetDialog] as const
    : !state.isSending ? ['Enviar ahora', () => void queue.retryNow()] as const : null;
  return (
    <View style={s.banner}>
      <View style={{ flex: 1 }}>
        <Text style={s.bannerTitle}>{queueNoticeText(state.pendingCount, state.isSending)}</Text>
        {state.lastError && <Text style={s.bannerText}>{state.lastError}</Text>}
      </View>
      {action && (
        <Pressable onPress={action[1]} accessibilityRole="button" style={{ padding: 6 }}>
          <Text style={s.bannerAction}>{action[0]}</Text>
        </Pressable>
      )}
    </View>
  );
}
