import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { parseQr, sheetSettingsProblem } from '../data/sheetUrlPolicy';
import { useDialog, useOperator, useSheet } from './AppContext';
import { CameraModal, CameraRequest } from './components/CameraModal';
import { AppButton, AppTextField, ErrorNotice } from './components/controls';
import { Palette, useThemedStyles } from './theme';

const makeStyles = (c: Palette) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  dialog: { borderRadius: 16, padding: 20, backgroundColor: c.surface },
  title: { color: c.text, fontSize: 18, fontWeight: '700' },
  hint: { color: c.muted, fontSize: 14, marginTop: 8 },
  small: { color: c.muted, fontSize: 13, marginTop: 8 },
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
});

function AppDialog({ title, visible, onClose, children }: { title: string; visible: boolean; onClose: () => void; children: ReactNode }) {
  const s = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Android already resizes the window for the keyboard; iOS needs the padding. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={s.dialog}>
          <Text style={s.title}>{title}</Text>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function OperatorDialog({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { operator, updateOperator } = useOperator();
  const s = useThemedStyles(makeStyles);
  return (
    <AppDialog title="Operario" visible={visible} onClose={onClose}>
      <Text style={s.hint}>Se usa en todos los registros que hagas desde este teléfono.</Text>
      <AppTextField label="Nombre" value={operator} onChange={updateOperator} placeholder="Tu nombre" maxLength={80} />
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
  const sheet = useSheet();
  const s = useThemedStyles(makeStyles);
  const [url, setUrl] = useState(sheet.sheetUrl);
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
    const problem = sheetSettingsProblem(url, key, sheet.hasKey);
    setError(problem);
    if (problem) return;
    sheet.updateSheet(url, key);
    setKey('');
    onClose();
  };

  return (
    <AppDialog title="Planilla" visible={visible} onClose={onClose}>
      <Text style={s.hint}>
        URL del Web App de Apps Script (termina en /exec) y la clave que muestra el menú Registro de tapas › Ver clave de acceso de la planilla.
        También puedes leerlas desde un código QR.
      </Text>
      <AppTextField label="URL del Web App" value={url} onChange={t => { setUrl(t); setError(''); }}
        placeholder="https://script.google.com/macros/s/…/exec" maxLength={300} />
      <AppTextField label="Clave" value={key} onChange={t => { setKey(t); setError(''); }} secret maxLength={100}
        placeholder={sheet.hasKey ? 'Guardada (déjala en blanco para mantenerla)' : ''} />
      {qrStatus !== '' && <Text style={s.small}>{qrStatus}</Text>}
      {error !== '' && <ErrorNotice text={error} />}
      <AppButton title="Leer QR con la cámara" onPress={scanQr} style={{ marginTop: 14 }} />
      <View style={s.row}>
        <AppButton title="Cancelar" onPress={onClose} style={{ flex: 1 }} />
        <AppButton title="Guardar" primary onPress={save} style={{ flex: 1 }} />
      </View>
      <CameraModal request={camera} onClose={() => setCamera(null)} />
    </AppDialog>
  );
}

/** The operator and spreadsheet dialogs, opened through useUi(). Mount once, inside AppProvider. */
export function AppDialogs() {
  const { dialog, closeDialog } = useDialog();
  return (
    <>
      <OperatorDialog visible={dialog === 'operator'} onClose={closeDialog} />
      {/* Mounted only while open, so every opening starts from what is saved. */}
      {dialog === 'sheet' && <SheetSettingsDialog visible onClose={closeDialog} />}
    </>
  );
}
