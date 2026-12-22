import { CameraView, useCameraPermissions } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAX_PHOTO_SIDE } from '../../reader/labelReader';
import { AppButton } from './controls';

/** The camera of the iPhone replaces the Zebra camera and its DataWedge trigger. */
export type CameraRequest =
  | { mode: 'photo'; onPhoto: (base64Jpeg: string) => void }
  | { mode: 'scan'; title: string; onCode: (code: string, type: string) => void };

const BARCODE_TYPES = ['qr', 'code128', 'code39', 'code93', 'ean13', 'ean8', 'itf14', 'upc_a', 'upc_e', 'datamatrix', 'pdf417', 'codabar', 'aztec'] as const;

/** Photo reduced to the reader's size, as JPEG base64 (the reader would shrink it anyway). */
async function shrinkPhoto(uri: string, width: number, height: number): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  const longest = Math.max(width, height);
  if (longest > MAX_PHOTO_SIDE) {
    context.resize(width >= height ? { width: MAX_PHOTO_SIDE, height: null } : { width: null, height: MAX_PHOTO_SIDE });
  }
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  return saved.base64 ?? '';
}

export function CameraModal({ request, onClose }: { request: CameraRequest | null; onClose: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scanned = useRef(false);
  const insets = useSafeAreaInsets();

  const close = () => { setReady(false); setBusy(false); setError(''); scanned.current = false; onClose(); };

  const takePhoto = async () => {
    if (request?.mode !== 'photo' || !camera.current) return;
    setBusy(true);
    try {
      const picture = await camera.current.takePictureAsync({ quality: 0.95 });
      const base64 = await shrinkPhoto(picture.uri, picture.width, picture.height);
      close();
      request.onPhoto(base64);
    } catch (e) {
      setBusy(false);
      setError(`No se pudo tomar la foto: ${e instanceof Error ? e.message : e}`);
    }
  };

  const onBarcode = ({ data, type }: { data: string; type: string }) => {
    if (request?.mode !== 'scan' || scanned.current) return;
    scanned.current = true;
    close();
    request.onCode(data, type);
  };

  const body = !permission ? <ActivityIndicator color="#fff" /> : !permission.granted ? (
    <View style={styles.center}>
      <Text style={styles.text}>Para leer la etiqueta o un código, la app necesita la cámara.</Text>
      <AppButton title="Permitir la cámara" primary onPress={() => void requestPermission()} />
    </View>
  ) : (
    <CameraView
      ref={camera}
      style={StyleSheet.absoluteFill}
      facing="back"
      onCameraReady={() => setReady(true)}
      barcodeScannerSettings={request?.mode === 'scan' ? { barcodeTypes: [...BARCODE_TYPES] } : undefined}
      onBarcodeScanned={request?.mode === 'scan' ? onBarcode : undefined}
    />
  );

  return (
    <Modal visible={request !== null} animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
      <View style={styles.root}>
        {body}
        <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
          <Text style={styles.title}>{request?.mode === 'scan' ? request.title : 'Apunta a la etiqueta completa'}</Text>
          {error !== '' && <Text style={[styles.text, { color: '#FCA5A5' }]}>{error}</Text>}
        </View>
        {request?.mode === 'photo' && permission?.granted && <View style={styles.frame} pointerEvents="none" />}
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
          <AppButton title="Cancelar" onPress={close} style={{ flex: 1 }} />
          {request?.mode === 'photo' && (
            <Pressable accessibilityRole="button" accessibilityLabel="Tomar foto" disabled={!ready || busy} onPress={() => void takePhoto()}
              style={[styles.shutter, { opacity: ready && !busy ? 1 : 0.5 }]}>
              {busy && <ActivityIndicator color="#1D5A3F" />}
            </Pressable>
          )}
          <View style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000', justifyContent: 'center' },
  center: { padding: 24, gap: 16 },
  top: { position: 'absolute', top: 0, left: 0, right: 0, padding: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  title: { color: '#fff', fontSize: 18, fontWeight: '700' },
  text: { color: '#fff', fontSize: 16 },
  frame: { position: 'absolute', left: '6%', right: '6%', top: '28%', bottom: '28%', borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)', borderRadius: 14 },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingTop: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  shutter: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#fff', borderWidth: 5, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
});
