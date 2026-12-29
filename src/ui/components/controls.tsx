import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, FlatList, Image, Modal, Pressable, StyleSheet, Text, TextInput, TextInputInstance, View, ViewStyle,
} from 'react-native';
import { SHIFTS } from '../../domain/fields';
import { useStatusMessage } from '../statusMessage';
import { Palette, useColors, useThemedStyles } from '../theme';

// Basic pieces shared by the screens (ui/components of the Android app).

const makeStyles = (c: Palette) => StyleSheet.create({
  button: { minHeight: 50, borderRadius: 12, borderWidth: 1, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center', borderColor: c.border, backgroundColor: c.surface },
  primaryButton: { backgroundColor: c.primary, borderColor: c.primary },
  smallButton: { minHeight: 38, paddingHorizontal: 12, borderRadius: 10 },
  buttonText: { color: c.text, fontWeight: '700', fontSize: 16 },
  primaryButtonText: { color: c.onPrimary },
  smallButtonText: { fontSize: 14 },
  card: { borderRadius: 16, borderWidth: 1, padding: 16, backgroundColor: c.surface, borderColor: c.border },
  sectionTitle: { color: c.text, fontSize: 17, fontWeight: '700' },
  divider: { height: 1, backgroundColor: c.border, marginTop: 8 },
  status: { color: c.muted, fontSize: 15, marginVertical: 10 },
  statusError: { color: c.danger },
  errorBox: { backgroundColor: c.dangerSoft, borderRadius: 10, padding: 12, marginTop: 10 },
  errorText: { color: c.danger, fontWeight: '600' },
  pill: { alignSelf: 'flex-start', backgroundColor: c.warningBackground, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4, marginTop: 8 },
  pillText: { color: c.warningText, fontSize: 13, fontWeight: '600' },
  field: { marginTop: 14 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: c.text, fontWeight: '600', fontSize: 15 },
  review: { color: c.danger, fontWeight: '700', fontSize: 13 },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 17, marginTop: 6, color: c.text, backgroundColor: c.surfaceAlt, borderColor: c.border },
  inputReview: { backgroundColor: c.dangerSoft, borderColor: c.danger },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 12, padding: 3, gap: 3, borderColor: c.border, backgroundColor: c.surfaceAlt, marginTop: 6 },
  segment: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: c.text, fontWeight: '700' },
  segmentTextSelected: { color: c.onPrimary },
  choices: { flexDirection: 'row', gap: 10, marginTop: 6 },
  choice: {
    flex: 1, minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: c.muted, backgroundColor: c.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  choiceMissing: { borderColor: c.danger, backgroundColor: c.dangerSoft },
  choiceText: { color: c.text, fontSize: 16, fontWeight: '700' },
  required: { color: c.warningText, fontWeight: '700', fontSize: 13 },
  dropdownText: { color: c.text, fontSize: 16 },
  dropdownEmpty: { color: c.muted },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { maxHeight: '60%', borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 18, paddingBottom: 34, backgroundColor: c.surface },
  sheetTitle: { color: c.text, fontWeight: '700', fontSize: 17, marginBottom: 8 },
  option: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  optionText: { color: c.text, fontSize: 16 },
  crop: { overflow: 'hidden', borderRadius: 6, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
});

export function AppButton(props: {
  title: string; onPress: () => void; primary?: boolean; disabled?: boolean; small?: boolean; style?: ViewStyle;
}) {
  const s = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        s.button, props.primary && s.primaryButton, props.small && s.smallButton,
        { opacity: props.disabled ? 0.5 : pressed ? 0.8 : 1 },
        props.style,
      ]}
    >
      <Text style={[s.buttonText, props.primary && s.primaryButtonText, props.small && s.smallButtonText]}>{props.title}</Text>
    </Pressable>
  );
}

export function AppCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const s = useThemedStyles(makeStyles);
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionTitle({ title, divider = true, first = false }: { title: string; divider?: boolean; first?: boolean }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={{ marginTop: first ? 0 : 22, marginBottom: 6 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {divider && <View style={s.divider} />}
    </View>
  );
}

export function StatusLine({ text, isError }: { text: string; isError: boolean }) {
  const s = useThemedStyles(makeStyles);
  if (!text) return null;
  return <Text style={[s.status, isError && s.statusError]}>{text}</Text>;
}

/** The app's current status message (see statusMessage.ts), or [fallback] when there is none. */
export function CurrentStatus({ fallback = '' }: { fallback?: string }) {
  const message = useStatusMessage();
  return <StatusLine text={message.text || fallback} isError={message.text !== '' && message.isError} />;
}

export function ErrorNotice({ text }: { text: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.errorBox}>
      <Text style={s.errorText}>{text}</Text>
    </View>
  );
}

export function NoticePill({ text }: { text: string }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.pill}>
      <Text style={s.pillText}>{text}</Text>
    </View>
  );
}

export function LoadingBar() {
  const c = useColors();
  return <ActivityIndicator color={c.primary} style={{ marginVertical: 8 }} />;
}

export interface LabelCropSource {
  /** Rectified label, 1000 pixels wide. */
  image: string;
  box: number[];
  /** Height of the rectified label: 960 for the cap one. */
  imageHeight?: number;
}

/** Piece of the rectified label behind a field, so the operator can compare. */
export function LabelCrop({ image, box, imageHeight = 960 }: LabelCropSource) {
  const s = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const [x0, y0, x1, y1] = box;
  const scale = width / (x1 - x0);
  return (
    <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={[s.crop, { height: width ? (y1 - y0) * scale : 0 }]}>
      {width > 0 && (
        <Image source={{ uri: image }} style={{ position: 'absolute', width: 1000 * scale, height: imageHeight * scale, left: -x0 * scale, top: -y0 * scale }} />
      )}
    </View>
  );
}

export function AppTextField({ registerInput, ...props }: {
  label: string; value: string; onChange: (value: string) => void; needsReview?: boolean; numeric?: boolean;
  placeholder?: string; maxLength?: number; secret?: boolean; crop?: LabelCropSource | null;
  registerInput?: (input: TextInputInstance | null) => void;
}) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.field}>
      <View style={s.labelRow}>
        <Text style={s.label}>{props.label}</Text>
        {props.needsReview && <Text style={s.review}>Revisar</Text>}
      </View>
      {props.crop && <LabelCrop {...props.crop} />}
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
        accessibilityLabel={props.label}
        style={[s.input, props.needsReview && s.inputReview]}
      />
    </View>
  );
}

/** Options as [value, text]. */
export type Option = [string, string];

export function SegmentedControl(props: {
  label: string; options: Option[]; value: string | null; onChange: (value: string) => void;
}) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  return (
    <View style={s.field}>
      <Text style={s.label}>{props.label}</Text>
      <View style={s.segments}>
        {props.options.map(([value, text]) => {
          const selected = value === props.value;
          const background = selected ? c.primary : 'transparent';
          return (
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => props.onChange(value)}
              style={[s.segment, { backgroundColor: background }]}>
              <Text style={[s.segmentText, selected && s.segmentTextSelected]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * An answer the operator must give: each option is a button with its own circle, and "Obligatorio" stays next
 * to the name until one is chosen. [isMissing] turns it red after trying to save without it.
 */
export function RequiredChoice(props: {
  label: string; options: Option[]; value: string | null; onChange: (value: string) => void; isMissing?: boolean;
  isNegative?: (value: string) => boolean;
}) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  const isEmpty = !props.options.some(([value]) => value === props.value);
  const isMissing = isEmpty && !!props.isMissing;
  return (
    <View style={s.field} accessibilityRole="radiogroup" accessibilityLabel={`${props.label}, obligatorio`}>
      <View style={s.labelRow}>
        <Text style={s.label}>{props.label}</Text>
        {isEmpty && <Text style={isMissing ? s.review : s.required}>{isMissing ? 'Falta elegir' : 'Obligatorio'}</Text>}
      </View>
      <View style={s.choices}>
        {props.options.map(([value, text]) => {
          const selected = value === props.value;
          const color = props.isNegative?.(value) ? c.danger : c.primary;
          return (
            <Pressable key={value} accessibilityRole="radio" accessibilityLabel={`${props.label}: ${text}`} accessibilityState={{ checked: selected }}
              onPress={() => props.onChange(value)}
              style={({ pressed }) => [
                s.choice, isMissing && s.choiceMissing, selected && { backgroundColor: color, borderColor: color }, { opacity: pressed ? 0.7 : 1 },
              ]}>
              <MaterialCommunityIcons name={selected ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={selected ? c.onPrimary : c.muted} />
              <Text style={[s.choiceText, selected && s.segmentTextSelected]}>{text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function YesNoControl({ label, value, onChange, isMissing }: {
  label: string; value: boolean | null; onChange: (v: boolean) => void; isMissing?: boolean;
}) {
  const current = value === null ? null : value ? 'si' : 'no';
  return (
    <RequiredChoice label={label} options={[['si', 'Sí'], ['no', 'No']]} value={current} isMissing={isMissing}
      onChange={v => onChange(v === 'si')} isNegative={v => v === 'no'} />
  );
}

export function ShiftControl({ value, onChange, isMissing }: { value: string; onChange: (v: string) => void; isMissing?: boolean }) {
  return <RequiredChoice label="Turno" options={SHIFTS.map(s => [s, s])} value={value || null} onChange={onChange} isMissing={isMissing} />;
}

/** A list to choose from, in a sheet that slides up. */
export function DropdownField(props: {
  label: string; options: Option[]; value: string; onChange: (v: string) => void; needsReview?: boolean; notice?: string | null;
}) {
  const s = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const text = props.options.find(([v]) => v === props.value)?.[1] ?? props.value;
  return (
    <View style={s.field}>
      <View style={s.labelRow}>
        <Text style={s.label}>{props.label}</Text>
        {props.needsReview && <Text style={s.review}>Revisar</Text>}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)}
        accessibilityLabel={`${props.label}: ${text || 'sin elegir'}${props.needsReview ? ', revisar' : ''}`}
        style={[s.input, { justifyContent: 'center' }, props.needsReview && s.inputReview]}>
        <Text style={[s.dropdownText, !text && s.dropdownEmpty]}>{text || 'Elegir…'}</Text>
      </Pressable>
      {props.notice && <NoticePill text={props.notice} />}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>{props.label}</Text>
          <FlatList
            data={props.options}
            keyExtractor={([v]) => v}
            renderItem={({ item: [value, label] }) => (
              <Pressable onPress={() => { props.onChange(value); setOpen(false); }} style={s.option}>
                <Text style={[s.optionText, { fontWeight: value === props.value ? '700' : '400' }]}>{label}</Text>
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
  const s = useThemedStyles(makeStyles);
  return (
    <View style={{ marginTop: 20 }}>
      {error !== '' && <ErrorNotice text={error} />}
      <View style={s.actions}>
        <AppButton title="Guardar" primary onPress={onSave} disabled={!enabled} style={{ flex: 1 }} />
        <AppButton title="Limpiar" onPress={onClear} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
