import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TextInput, TextInputInstance, View, ViewStyle,
} from 'react-native';
import { SHIFTS } from '../../domain/fields';
import { useColors } from '../theme';

// Basic pieces shared by the screens (ui/components of the Android app).

export function AppButton(props: {
  title: string; onPress: () => void; primary?: boolean; disabled?: boolean; small?: boolean; style?: ViewStyle;
}) {
  const c = useColors();
  const background = props.primary ? c.primary : c.surface;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button, props.small && styles.smallButton,
        { backgroundColor: background, borderColor: props.primary ? c.primary : c.border, opacity: props.disabled ? 0.5 : pressed ? 0.8 : 1 },
        props.style,
      ]}
    >
      <Text style={{ color: props.primary ? c.onPrimary : c.text, fontWeight: '700', fontSize: props.small ? 14 : 16 }}>{props.title}</Text>
    </Pressable>
  );
}

export function AppCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
}

export function SectionTitle({ title, divider = true, first = false }: { title: string; divider?: boolean; first?: boolean }) {
  const c = useColors();
  return (
    <View style={{ marginTop: first ? 0 : 22, marginBottom: 6 }}>
      <Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{title}</Text>
      {divider && <View style={{ height: 1, backgroundColor: c.border, marginTop: 8 }} />}
    </View>
  );
}

export function StatusLine({ text, isError }: { text: string; isError: boolean }) {
  const c = useColors();
  if (!text) return null;
  return <Text style={{ color: isError ? c.danger : c.muted, fontSize: 15, marginVertical: 10 }}>{text}</Text>;
}

export function ErrorNotice({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.dangerSoft, borderRadius: 10, padding: 12, marginTop: 10 }}>
      <Text style={{ color: c.danger, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function NoticePill({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.warningBackground, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, marginTop: 8 }}>
      <Text style={{ color: c.warningText, fontSize: 13, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function LoadingBar() {
  const c = useColors();
  return <ActivityIndicator color={c.primary} style={{ marginVertical: 8 }} />;
}

/** Piece of the rectified label (1000 × 960) behind a field, so the operator can compare. */
export function LabelCrop({ image, box }: { image: string; box: number[] }) {
  const [width, setWidth] = useState(0);
  const [x0, y0, x1, y1] = box;
  const scale = width / (x1 - x0);
  return (
    <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ height: width ? (y1 - y0) * scale : 0, overflow: 'hidden', borderRadius: 6, marginTop: 6 }}>
      {width > 0 && (
        <Image source={{ uri: image }} style={{ position: 'absolute', width: 1000 * scale, height: 960 * scale, left: -x0 * scale, top: -y0 * scale }} />
      )}
    </View>
  );
}

export function AppTextField({ registerInput, ...props }: {
  label: string; value: string; onChange: (value: string) => void; needsReview?: boolean; numeric?: boolean;
  placeholder?: string; maxLength?: number; secret?: boolean; crop?: { image: string; box: number[] } | null;
  registerInput?: (input: TextInputInstance | null) => void;
}) {
  const c = useColors();
  const borderColor = props.needsReview ? c.danger : c.border;
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>{props.label}</Text>
        {props.needsReview && <Text style={{ color: c.danger, fontWeight: '700', fontSize: 13 }}>Revisar</Text>}
      </View>
      {props.crop && <LabelCrop image={props.crop.image} box={props.crop.box} />}
      <TextInput
        ref={registerInput}
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        placeholderTextColor={c.muted}
        keyboardType={props.numeric ? 'number-pad' : 'default'}
        maxLength={props.maxLength}
        secureTextEntry={props.secret}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, { color: c.text, backgroundColor: props.needsReview ? c.dangerSoft : c.surfaceAlt, borderColor }]}
      />
    </View>
  );
}

/** Options as [value, text]. */
export type Option = [string, string];

export function SegmentedControl(props: {
  label: string; options: Option[]; value: string | null; onChange: (value: string) => void; isNegative?: (value: string) => boolean;
}) {
  const c = useColors();
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={{ color: c.text, fontWeight: '600', fontSize: 15, marginBottom: 6 }}>{props.label}</Text>
      <View style={[styles.segments, { borderColor: c.border, backgroundColor: c.surfaceAlt }]}>
        {props.options.map(([value, text]) => {
          const selected = value === props.value;
          const negative = props.isNegative?.(value) ?? false;
          const background = selected ? (negative ? c.danger : c.primary) : 'transparent';
          return (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => props.onChange(value)}
              style={[styles.segment, { backgroundColor: background }]}>
              <Text style={{ color: selected ? c.onPrimary : c.text, fontWeight: '700' }}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function YesNoControl({ label, value, onChange }: { label: string; value: boolean | null; onChange: (v: boolean) => void }) {
  const current = value === null ? null : value ? 'si' : 'no';
  return (
    <SegmentedControl label={label} options={[['si', 'Sí'], ['no', 'No']]} value={current}
      onChange={v => onChange(v === 'si')} isNegative={v => v === 'no'} />
  );
}

export function ShiftControl({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <SegmentedControl label="Turno" options={SHIFTS.map(s => [s, s])} value={value || null} onChange={onChange} />;
}

/** A list to choose from, in a sheet that slides up. */
export function DropdownField(props: { label: string; options: Option[]; value: string; onChange: (v: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const text = props.options.find(([v]) => v === props.value)?.[1] ?? props.value;
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>{props.label}</Text>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)}
        style={[styles.input, { backgroundColor: c.surfaceAlt, borderColor: c.border, justifyContent: 'center' }]}>
        <Text style={{ color: text ? c.text : c.muted, fontSize: 16 }}>{text || 'Elegir…'}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
        <View style={[styles.sheet, { backgroundColor: c.surface }]}>
          <Text style={{ color: c.text, fontWeight: '700', fontSize: 17, marginBottom: 8 }}>{props.label}</Text>
          <FlatList
            data={props.options}
            keyExtractor={([v]) => v}
            renderItem={({ item: [value, label] }) => (
              <Pressable onPress={() => { props.onChange(value); setOpen(false); }} style={[styles.option, { borderColor: c.border }]}>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: value === props.value ? '700' : '400' }}>{label}</Text>
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

/** "Guardar" and "Limpiar" at the end of a form, with the first problem above them. */
export function FormActions({ error, onSave, onClear, enabled = true }: { error: string; onSave: () => void; onClear: () => void; enabled?: boolean }) {
  return (
    <View style={{ marginTop: 20 }}>
      {error !== '' && <ErrorNotice text={error} />}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <AppButton title="Guardar" primary onPress={onSave} disabled={!enabled} style={{ flex: 1 }} />
        <AppButton title="Limpiar" onPress={onClear} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  smallButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 10 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17, marginTop: 6 },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3, gap: 3 },
  segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '60%', borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 18, paddingBottom: 34 },
  option: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
});
