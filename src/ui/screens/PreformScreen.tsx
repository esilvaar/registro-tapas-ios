import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image, Text, View } from 'react-native';
import { PREFORM_LABEL_HEIGHT, PREFORM_LABEL_WIDTH } from '../../reader/preformLabelEngine';
import { preformLabelReader } from '../../reader/preformLabelReader';
import { useUi } from '../AppContext';
import { AppButton, CurrentStatus, ErrorNotice, LoadingBar } from '../components/controls';
import { PhotoSourceButton } from '../components/photos';
import { ReadingProgress } from '../components/ReadingProgress';
import { notify } from '../statusMessage';
import { useColors } from '../theme';
import { PreformFormCard, useOptionLists, usePreformForm } from './PreformForm';

/** The model is loaded when this screen opens for the first time, not when the app starts. */
function usePreformReader() {
  useEffect(() => { preformLabelReader.preload(); }, []);
  return useSyncExternalStore(preformLabelReader.subscribe, preformLabelReader.getState);
}

/**
 * Preform load: "Reconocer" fills the data from a photo of the pallet label and "Escanear código" reads its
 * barcode (only the SSCC), in any order. Every field stays editable; FIFO is not on the label.
 */
export function PreformScreen() {
  const ui = useUi();
  const c = useColors();
  const form = usePreformForm(useOptionLists());
  const reader = usePreformReader();
  const [busy, setBusy] = useState(false);
  /** The photo being read. The handlers of a later render apply the result, so nothing typed meanwhile is lost. */
  const current = useRef(0);
  const applyLabel = useRef(form.applyLabel);
  useEffect(() => { applyLabel.current = form.applyLabel; });

  const readPhoto = async (base64: string) => {
    const mine = ++current.current;
    setBusy(true);
    notify('');
    try {
      const result = await preformLabelReader.read(base64);
      if (mine !== current.current) return; // "Limpiar" was pressed meanwhile
      if (result.isLabelFound) applyLabel.current(result);
      else notify(result.message, true);
    } catch (e) {
      if (mine === current.current) notify(e instanceof Error ? e.message : 'Error al leer', true);
    } finally {
      if (mine === current.current) setBusy(false);
    }
  };

  const clear = () => {
    current.current++;
    setBusy(false);
    form.clear();
    form.scrollToTop();
    notify('Formulario limpio. Reconoce la etiqueta o escanea el código del siguiente.');
  };

  const { barcode, symbology } = form.entry;
  return (
    <View>
      <PhotoSourceButton title="Reconocer" guide="preform" disabled={busy} onPhoto={b => void readPhoto(b)} />
      <AppButton title="Escanear código" disabled={busy}
        onPress={() => ui.openCamera({ mode: 'scan', title: 'Apunta al código de barras del pallet', onCode: form.applyBarcode })} />
      {reader.kind === 'failed' && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <ErrorNotice text={`No se pudo cargar el lector de preforma: ${reader.message}`} />
          <AppButton title="Reintentar" onPress={preformLabelReader.retry} />
        </View>
      )}
      {!busy && reader.kind === 'loading' && <LoadingBar />}
      {busy ? <ReadingProgress isReaderLoading={reader.kind === 'loading'} /> : <CurrentStatus fallback={reader.kind === 'loading' ? 'Preparando el lector de preforma…' : 'Listo. Reconoce la etiqueta de la preforma.'} />}
      <PreformFormCard form={form} busy={busy} onClear={clear}>
        {barcode !== '' && (
          <Text style={{ color: c.text, fontWeight: '600', fontSize: 15, marginTop: 8 }}>{barcode}{symbology ? ` · ${symbology}` : ''}</Text>
        )}
        {form.labelImage && (
          <Image source={{ uri: form.labelImage }} accessibilityLabel="Etiqueta enderezada"
            style={{ alignSelf: 'center', width: '70%', aspectRatio: PREFORM_LABEL_WIDTH / PREFORM_LABEL_HEIGHT, borderRadius: 10, marginTop: 12 }} />
        )}
      </PreformFormCard>
    </View>
  );
}
