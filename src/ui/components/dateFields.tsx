import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LocalDates } from '../../domain/fieldFormat';
import { Palette, useColors, useThemedStyles } from '../theme';

const makeStyles = (c: Palette) => StyleSheet.create({
  field: { marginTop: 14 },
  label: { color: c.text, fontWeight: '600', fontSize: 15, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { color: c.primary, fontWeight: '700', fontSize: 16 },
});

/** yyyy-mm-dd → local Date (noon, so a time zone change never moves the day). */
function parseIso(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return y ? new Date(y, m - 1, d, 12) : new Date();
}

function parseTime(time: string): Date {
  const [h, m] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(h || 0, m || 0, 0, 0);
  return date;
}

const pad = (n: number) => String(n).padStart(2, '0');

function Field({ label, style, children }: { label: string; style?: ViewStyle; children: React.ReactNode }) {
  const s = useThemedStyles(makeStyles);
  return (
    <View style={[s.field, style]}>
      <Text style={s.label}>{label}</Text>
      <View style={s.row}>{children}</View>
    </View>
  );
}

/** Date as yyyy-mm-dd with the native iOS picker. [allowEmpty] adds a button to clear it (filters). */
export function DateField(props: { label: string; value: string; onChange: (v: string) => void; allowEmpty?: boolean; style?: ViewStyle }) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  return (
    <Field label={props.label} style={props.style}>
      {props.value === '' ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${props.label}: sin fecha. Elegir hoy`} onPress={() => props.onChange(LocalDates.today())}>
          <Text style={s.empty}>Sin fecha</Text>
        </Pressable>
      ) : (
        <DateTimePicker mode="date" display="compact" locale="es-CL" value={parseIso(props.value)}
          onValueChange={(_, date) => props.onChange(LocalDates.iso(date))} />
      )}
      {props.allowEmpty && props.value !== '' && (
        <Pressable accessibilityRole="button" accessibilityLabel="Quitar fecha" hitSlop={8} onPress={() => props.onChange('')}>
          <MaterialCommunityIcons name="close" size={20} color={c.muted} />
        </Pressable>
      )}
    </Field>
  );
}

/** Time as hh:mm with the native iOS picker. */
export function TimeField(props: { label: string; value: string; onChange: (v: string) => void; style?: ViewStyle }) {
  return (
    <Field label={props.label} style={props.style}>
      <DateTimePicker mode="time" display="compact" locale="es-CL" value={parseTime(props.value)}
        onValueChange={(_, date) => props.onChange(`${pad(date.getHours())}:${pad(date.getMinutes())}`)} />
    </Field>
  );
}
