import { useState } from 'react';
import { Image, Text, View } from 'react-native';
import { preformLabelReader } from '../../reader/preformLabelReader';
import { CurrentStatus, LoadingBar, NoticePill } from '../components/controls';
import { PhotoSourceButton } from '../components/photos';
import { notify } from '../statusMessage';
import { useColors } from '../theme';
import { PreformFormCard, useOptionLists, usePreformForm } from './PreformForm';

/**
 * Preform load from a photo of the pallet label (camera or gallery). The AI model that reads it comes
 * later (src/reader/preformLabelReader.ts); until then the photo stays on screen to copy the data by hand.
 */
export function PreformLabelScreen() {
  const c = useColors();
  const lists = useOptionLists();
  const form = usePreformForm(lists);
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const readPhoto = async (base64: string) => {
    setPhoto(`data:image/jpeg;base64,${base64}`);
    if (!preformLabelReader.isAvailable) {
      notify('Foto lista. El lector de etiquetas de preforma aún no está instalado: copia los datos de la foto.');
      return;
    }
    setBusy(true);
    notify('Leyendo la etiqueta…');
    try {
      const result = await preformLabelReader.read(base64);
      if (!result.isLabelFound) { notify(result.message, true); return; }
      const keys = Object.keys(result.fields);
      form.fill({
        values: Object.fromEntries(keys.map(k => [k, result.fields[k].value])),
        barcode: '',
        doubtful: keys.filter(k => !result.fields[k].isConfident),
      });
      const seconds = (result.totalMs / 1000).toFixed(1).replace('.', ',');
      notify(`Reconocida en ${seconds} s. Revisa los datos, elige la prueba de inspección y guarda.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Error al leer', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <Text style={{ color: c.muted, fontSize: 14, marginBottom: 12 }}>
        Toma una foto de la etiqueta del pallet, o elige una de la galería, para llenar los datos. También puedes escribirlos a mano.
      </Text>
      <PhotoSourceButton title="Leer etiqueta" disabled={busy} onPhoto={b => void readPhoto(b)} />
      {!preformLabelReader.isAvailable && <NoticePill text="Lector con IA en preparación: por ahora los datos se escriben a mano" />}
      {busy && <LoadingBar />}
      <CurrentStatus fallback="Listo. Toma una foto de la etiqueta de la preforma." />
      <PreformFormCard form={form} clearedMessage="Formulario limpio. Toma la foto de la siguiente etiqueta.">
        {photo && (
          <Image source={{ uri: photo }} resizeMode="contain" accessibilityLabel="Foto de la etiqueta"
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 10, marginTop: 8, backgroundColor: c.surfaceAlt }} />
        )}
      </PreformFormCard>
    </View>
  );
}
