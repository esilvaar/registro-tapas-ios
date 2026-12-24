import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ErrorBoundaryProps } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { AppButton } from './components/controls';
import { Palette, useColors, useThemedStyles } from './theme';

const makeStyles = (c: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background, padding: 24, justifyContent: 'center', gap: 12 },
  title: { color: c.text, fontSize: 20, fontWeight: '700' },
  text: { color: c.muted, fontSize: 15 },
  detail: { color: c.danger, fontSize: 13 },
});

/**
 * What a route shows if it fails while rendering, instead of a blank screen. Records already saved stay in
 * the phone's queue: retrying only draws the screen again. Route files export it as `ErrorBoundary`.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  console.error('Screen failed', error);
  return (
    <View style={s.root}>
      <MaterialCommunityIcons name="alert-circle-outline" size={40} color={c.danger} />
      <Text style={s.title}>Algo falló en esta pantalla</Text>
      <Text style={s.text}>Los registros ya guardados siguen en el teléfono. Toca Reintentar; si vuelve a fallar, cierra y abre la app.</Text>
      <Text style={s.detail} selectable>{error.message}</Text>
      <AppButton title="Reintentar" primary onPress={() => void retry()} />
    </View>
  );
}
