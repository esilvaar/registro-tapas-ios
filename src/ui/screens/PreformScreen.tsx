import { useState } from 'react';
import { Text, View } from 'react-native';
import { simulatePreform } from '../../domain/preformSimulator';
import { useUi } from '../AppContext';
import { AppButton, CurrentStatus, NoticePill } from '../components/controls';
import { notify } from '../statusMessage';
import { useColors } from '../theme';
import { PreformFormCard, useOptionLists, usePreformForm } from './PreformForm';

/** Preform load: the camera reads the pallet barcode and fills the data; every field stays editable. */
export function PreformScreen() {
  const ui = useUi();
  const c = useColors();
  const lists = useOptionLists();
  const form = usePreformForm(lists);
  const [barcodeType, setBarcodeType] = useState('');

  const onScan = (code: string, type: string) => {
    form.fill({ values: simulatePreform(code, lists), barcode: code });
    setBarcodeType(type);
    notify('Código leído. Revisa los datos, elige la prueba de inspección y guarda.');
  };

  const barcode = form.reading?.barcode ?? '';
  return (
    <View>
      <Text style={{ color: c.muted, fontSize: 14, marginBottom: 12 }}>
        Escanea el código de barras del pallet con la cámara para llenar los datos, o escríbelos a mano.
      </Text>
      <AppButton title="Escanear código" primary
        onPress={() => ui.openCamera({ mode: 'scan', title: 'Apunta al código de barras del pallet', onCode: onScan })} />
      <CurrentStatus fallback="Listo. Escanea el código de barras de la preforma." />
      <PreformFormCard form={form} clearedMessage="Formulario limpio. Escanea o escribe los datos del siguiente.">
        {barcode !== '' && (
          <View style={{ marginTop: 8 }}>
            <Text style={{ color: c.text, fontWeight: '600', fontSize: 15 }}>{barcode}{barcodeType ? ` · ${barcodeType}` : ''}</Text>
            <NoticePill text="Datos de prueba: aún no se lee el contenido real del código" />
          </View>
        )}
      </PreformFormCard>
    </View>
  );
}
