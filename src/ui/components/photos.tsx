import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUi } from '../AppContext';
import type { IconName } from '../Navigation';
import { notify } from '../statusMessage';
import { Palette, useColors, useThemedStyles } from '../theme';
import type { LabelGuide } from './CameraModal';
import { pickPhotoFromGallery } from './photoProcessing';

const makeStyles = (c: Palette) => StyleSheet.create({
  button: {
    minHeight: 54, borderRadius: 12, backgroundColor: c.primary, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10, paddingHorizontal: 18, marginBottom: 16,
  },
  buttonText: { color: c.onPrimary, fontWeight: '700', fontSize: 16 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 18, paddingTop: 10, backgroundColor: c.surface },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: 12 },
  sheetTitle: { color: c.text, fontWeight: '700', fontSize: 17, marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  optionIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  optionBody: { flex: 1 },
  optionTitle: { color: c.text, fontSize: 16, fontWeight: '600' },
  optionHint: { color: c.muted, fontSize: 13, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: 58 },
  cancel: { minHeight: 50, borderRadius: 12, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  cancelText: { color: c.text, fontWeight: '700', fontSize: 16 },
});

type Source = 'camera' | 'gallery';

function SourceOption({ icon, title, hint, onPress }: { icon: IconName; title: string; hint: string; onPress: () => void }) {
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [s.option, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={s.optionIcon}><MaterialCommunityIcons name={icon} size={24} color={c.primary} /></View>
      <View style={s.optionBody}>
        <Text style={s.optionTitle}>{title}</Text>
        <Text style={s.optionHint}>{hint}</Text>
      </View>
    </Pressable>
  );
}

/**
 * One button for the label photo: it opens a sheet to take it with the camera or choose it from the
 * gallery. Both give an upright JPEG base64 to [onPhoto].
 */
export function PhotoSourceButton({ title, disabled, guide = 'cap', onPhoto }: {
  title: string; disabled?: boolean; guide?: LabelGuide; onPhoto: (base64Jpeg: string) => void;
}) {
  const ui = useUi();
  const c = useColors();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const blocked = !!disabled || preparing;
  // iOS presents one modal at a time: the camera or the gallery opens only after this sheet is gone.
  const chosen = useRef<Source | null>(null);

  const start = async (source: Source) => {
    if (source === 'camera') { ui.openCamera({ mode: 'photo', guide, onPhoto }); return; }
    try {
      const photo = await pickPhotoFromGallery(() => setPreparing(true));
      if (photo) onPhoto(photo);
    } catch (e) {
      notify(`No se pudo abrir la foto: ${e instanceof Error ? e.message : e}`, true);
    } finally {
      setPreparing(false);
    }
  };

  const afterClose = () => {
    const source = chosen.current;
    chosen.current = null;
    if (source) void start(source);
  };

  const choose = (source: Source) => {
    chosen.current = source;
    setOpen(false);
    // Android has no onDismiss: its modal is gone at once.
    if (Platform.OS !== 'ios') afterClose();
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: blocked, busy: preparing }} accessibilityHint="Abre las opciones: cámara o galería"
        disabled={blocked} onPress={() => setOpen(true)}
        style={({ pressed }) => [s.button, { opacity: blocked ? 0.5 : pressed ? 0.8 : 1 }]}>
        {preparing ? <ActivityIndicator color={c.onPrimary} /> : <MaterialCommunityIcons name="camera-outline" size={22} color={c.onPrimary} />}
        <Text style={s.buttonText}>{preparing ? 'Preparando la foto…' : title}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} onDismiss={afterClose}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Cerrar" />
        <View style={[s.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={s.handle} />
          <Text style={s.sheetTitle}>{title}</Text>
          <SourceOption icon="camera-outline" title="Tomar fotografía" hint="Apunta la cámara a la etiqueta completa" onPress={() => choose('camera')} />
          <View style={s.divider} />
          <SourceOption icon="image-outline" title="Subir foto de la galería" hint="Elige una foto que ya tomaste" onPress={() => choose('gallery')} />
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={s.cancel}>
            <Text style={s.cancelText}>Cancelar</Text>
          </Pressable>
        </View>
      </Modal>
    </>
  );
}
