import DateTimePicker from '@react-native-community/datetimepicker';
import { Pressable, Text, View, ViewStyle } from 'react-native';
import { LocalDates } from '../../domain/fieldFormat';
import { useColors } from '../theme';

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
  const c = useColors();
  return (
    <View style={[{ marginTop: 14 }, style]}>
      <Text style={{ color: c.text, fontWeight: '600', fontSize: 15, marginBottom: 6 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{children}</View>
    </View>
  );
}

/** Date as yyyy-mm-dd with the native iOS picker. [allowEmpty] adds a button to clear it (filters). */
export function DateField(props: { label: string; value: string; onChange: (v: string) => void; allowEmpty?: boolean; style?: ViewStyle }) {
  const c = useColors();
  return (
    <Field label={props.label} style={props.style}>
      {props.value === '' ? (
        <Pressable onPress={() => props.onChange(LocalDates.today())}>
          <Text style={{ color: c.primary, fontWeight: '700', fontSize: 16 }}>Sin fecha</Text>
        </Pressable>
      ) : (
        <DateTimePicker mode="date" display="compact" locale="es-CL" value={parseIso(props.value)}
          onValueChange={(_, date) => props.onChange(LocalDates.iso(date))} />
      )}
      {props.allowEmpty && props.value !== '' && (
        <Pressable accessibilityLabel="Quitar fecha" onPress={() => props.onChange('')}>
          <Text style={{ color: c.muted, fontSize: 18 }}>✕</Text>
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
