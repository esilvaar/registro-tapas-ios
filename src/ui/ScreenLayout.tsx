import { createContext, ReactNode, useCallback, useContext, useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, ScrollViewInstance, StyleSheet, Text } from 'react-native';
import { QueueBanner } from './Navigation';
import { Palette, useThemedStyles } from './theme';

const ScrollTopContext = createContext<() => void>(() => undefined);

/** Scrolls the current screen back to the top (after saving a form). */
export const useScrollToTop = () => useContext(ScrollTopContext);

const makeStyles = (c: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: 16, paddingTop: 20 },
  title: { color: c.text, fontSize: 28, fontWeight: '700', marginBottom: 18 },
});

/** Title of each page: a greeting on Inicio, the section name elsewhere. */
export function PageHeader({ title }: { title: string }) {
  const s = useThemedStyles(makeStyles);
  return <Text accessibilityRole="header" style={s.title}>{title}</Text>;
}

/** Common frame of the form screens: title, queue notice and a scroll that leaves room for the keyboard. */
export function ScreenScroll({ title, children }: { title: string; children: ReactNode }) {
  const s = useThemedStyles(makeStyles);
  const scroll = useRef<ScrollViewInstance>(null);
  const scrollToTop = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: true }), []);
  return (
    // Android resizes the window for the keyboard by itself; iOS needs the padding.
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.flex}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <PageHeader title={title} />
        <QueueBanner />
        <ScrollTopContext.Provider value={scrollToTop}>{children}</ScrollTopContext.Provider>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
