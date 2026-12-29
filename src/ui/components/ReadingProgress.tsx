import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Palette, useColors, useThemedStyles } from '../theme';

const makeStyles = (c: Palette) => StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginVertical: 12,
    borderRadius: 14, borderWidth: 1, borderColor: c.primary, backgroundColor: c.primarySoft,
  },
  body: { flex: 1 },
  title: { color: c.text, fontSize: 16, fontWeight: '700' },
  step: { color: c.muted, fontSize: 14, marginTop: 2 },
  seconds: { color: c.primary, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
});

/** Shown while a photo is read. The seconds keep counting, so it is clear that the app is still working. */
export function ReadingProgress({ isReaderLoading }: { isReaderLoading: boolean }) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={s.box} accessible accessibilityRole="progressbar" accessibilityLabel="Extrayendo los datos de la etiqueta">
      <ActivityIndicator size="large" color={c.primary} />
      <View style={s.body}>
        <Text style={s.title}>Extrayendo los datos…</Text>
        <Text style={s.step}>
          {isReaderLoading ? 'Preparando el lector. Solo tarda la primera vez.' : 'Buscando la etiqueta y leyendo sus campos.'}
        </Text>
      </View>
      <Text style={s.seconds}>{seconds} s</Text>
    </View>
  );
}
