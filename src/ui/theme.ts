import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

/** Same palette as the Android app (ui/theme/Color.kt) and the web app. */
export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  primarySoft: string;
  onPrimary: string;
  danger: string;
  dangerSoft: string;
  ok: string;
  warningBackground: string;
  warningText: string;
  isDark: boolean;
}

export const LightPalette: Palette = {
  background: '#F3F4F6', surface: '#FFFFFF', surfaceAlt: '#F9FAFB', text: '#111827', muted: '#5B6472',
  border: '#E2E5EA', primary: '#1D5A3F', primarySoft: '#E7F2EC', onPrimary: '#FFFFFF', danger: '#B42318',
  dangerSoft: '#FEF3F2', ok: '#067647', warningBackground: 'rgba(245,158,11,0.18)', warningText: '#92400E', isDark: false,
};

export const DarkPalette: Palette = {
  background: '#0F1216', surface: '#171B21', surfaceAlt: '#1D222A', text: '#E8EAED', muted: '#9AA3AF',
  border: '#2B313A', primary: '#3F9A6E', primarySoft: '#183326', onPrimary: '#FFFFFF', danger: '#F97066',
  dangerSoft: '#3A1A17', ok: '#47CD89', warningBackground: 'rgba(245,158,11,0.18)', warningText: '#FBBF24', isDark: true,
};

export function useColors(): Palette {
  return useColorScheme() === 'dark' ? DarkPalette : LightPalette;
}

/**
 * Styles that depend on the palette, created once per theme (not on every render):
 * `const s = useThemedStyles(makeStyles)` with `const makeStyles = (c: Palette) => StyleSheet.create({...})`.
 * Keep the factory at module level, so its identity never changes.
 */
export function useThemedStyles<T>(factory: (c: Palette) => T): T {
  const c = useColors();
  return useMemo(() => factory(c), [factory, c]);
}
