import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { parseQr, sheetSettingsProblem } from '../data/sheetUrlPolicy';
import { useApp } from './AppContext';
import { CameraModal, CameraRequest } from './components/CameraModal';
import { AppButton, AppTextField, ErrorNotice } from './components/controls';
import { useColors } from './theme';

function AppDialog({ title, visible, onClose, children }: { title: string; visible: boolean; onClose: () => void; children: ReactNode }) {
  const c = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.dialog, { backgroundColor: c.surface }]}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{title}</Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function OperatorDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const app = useApp();
  const c = useColors();
  return (
    <AppDialog title="Operario" visible={visible} onClose={onClose}>
      <Text style={{ color: c.muted, fontSize: 14, marginTop: 8 }}>Se usa en todos los registros que hagas desde este teléfono.</Text>
      <AppTextField label="Nombre" value={app.operator} onChange={app.updateOperator} placeholder="Tu nombre" maxLength={80} />
      <AppButton title="Listo" primary onPress={onClose} style={{ marginTop: 18 }} />
    </AppDialog>
  );
}

function qrMessage(hasUrl: boolean, hasKey: boolean) {
  if (hasUrl && hasKey) return 'QR leído: URL y clave.';
  return hasUrl ? 'QR leído: URL.' : 'QR leído: clave.';
}

/**
 * Spreadsheet settings. The saved key is never shown: left blank, it is kept. With the camera a QR code
 * with the URL, the key or both can be read. Mount it only while open, so every opening starts from what is saved.
 */
export function SheetSettingsDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const app = useApp();
  const c = useColors();
  const [url, setUrl] = useState(app.sheetUrl);
  const [key, setKey] = useState('');
  const [error, setError] = useState('');
  const [qrStatus, setQrStatus] = useState('');
  // iOS shows one modal at a time from each screen: the camera is presented from inside this dialog.
  const [camera, setCamera] = useState<CameraRequest | null>(null);

  const scanQr = () => setCamera({
    mode: 'scan', title: 'Apunta al código QR de la planilla',
    onCode: code => {
      const qr = parseQr(code);
      if (qr.url) setUrl(qr.url);
      if (qr.key) setKey(qr.key);
      setError('');
      setQrStatus(qrMessage(qr.url !== null, qr.key !== null));
    },
  });

  const save = () => {
    const problem = sheetSettingsProblem(url, key, app.hasKey);
    setError(problem);
    if (problem) return;
    app.updateSheet(url, key);
    setKey('');
    onClose();
  };

  return (
    <AppDialog title="Planilla" visible={visible} onClose={onClose}>
      <Text style={{ color: c.muted, fontSize: 14, marginTop: 8 }}>
        URL del Web App de Apps Script (termina en /exec) y la clave que muestra el menú Registro de tapas › Ver clave de acceso de la planilla.
        También puedes leerlas desde un código QR.
      </Text>
      <AppTextField label="URL del Web App" value={url} onChange={t => { setUrl(t); setError(''); }}
        placeholder="https://script.google.com/macros/s/…/exec" maxLength={300} />
      <AppTextField label="Clave" value={key} onChange={t => { setKey(t); setError(''); }} secret maxLength={100}
        placeholder={app.hasKey ? 'Guardada (déjala en blanco para mantenerla)' : ''} />
      {qrStatus !== '' && <Text style={{ color: c.muted, fontSize: 13, marginTop: 8 }}>{qrStatus}</Text>}
      {error !== '' && <ErrorNotice text={error} />}
      <AppButton title="Leer QR con la cámara" onPress={scanQr} style={{ marginTop: 14 }} />
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
        <AppButton title="Cancelar" onPress={onClose} style={{ flex: 1 }} />
        <AppButton title="Guardar" primary onPress={save} style={{ flex: 1 }} />
      </View>
      <CameraModal request={camera} onClose={() => setCamera(null)} />
    </AppDialog>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  dialog: { borderRadius: 16, padding: 20 },
});
