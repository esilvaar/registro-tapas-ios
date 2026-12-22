import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, ScrollViewInstance, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SheetConfig } from './src/data/appsScriptClient';
import { SheetConfigStore } from './src/data/deviceStorage';
import { applySheetConfig, prefs, queue } from './src/data/services';
import { readerBridge, ReaderHost } from './src/reader/readerBridge';
import { AppProvider, useApp } from './src/ui/AppContext';
import { CameraModal, CameraRequest } from './src/ui/components/CameraModal';
import { AppButton, StatusLine } from './src/ui/components/controls';
import { OperatorDialog, SheetSettingsDialog } from './src/ui/Dialogs';
import { BottomNavigation, HomeMenu, QueueBanner, Screen, SCREENS, TopBar } from './src/ui/Navigation';
import { PackagingScreen } from './src/ui/screens/PackagingScreen';
import { PreformScreen } from './src/ui/screens/PreformScreen';
import { RecordsScreen } from './src/ui/screens/RecordsScreen';
import { useColors } from './src/ui/theme';

/** Header of each page: a greeting on Inicio, the section name elsewhere. */
function PageHeader({ screen }: { screen: Screen }) {
  const c = useColors();
  const { operator } = useApp();
  const greeting = operator.trim() ? `Hola, ${operator.trim().split(' ')[0]}` : 'Bienvenido';
  return <Text style={{ color: c.text, fontSize: 28, fontWeight: '700', marginBottom: 18 }}>{screen === 'HOME' ? greeting : SCREENS[screen].title}</Text>;
}

/** Status on Inicio while the reader prepares. Reading and saving work offline; only Registros needs the connection. */
function ReaderStatus() {
  const state = useSyncExternalStore(readerBridge.subscribe, readerBridge.getState);
  if (state.kind === 'failed') {
    return (
      <View style={{ marginBottom: 12 }}>
        <StatusLine text={state.message} isError />
        <AppButton title="Reintentar" onPress={() => readerBridge.retry()} />
      </View>
    );
  }
  return <StatusLine text={state.kind === 'loading' ? 'Preparando el lector…' : 'Listo. Toca Envasado y Tapado para reconocer una etiqueta.'} isError={false} />;
}

function Shell({ scroll }: { scroll: React.RefObject<ScrollViewInstance | null> }) {
  const app = useApp();
  const c = useColors();
  const [screen, setScreen] = useState<Screen>('HOME');
  const [operatorDialog, setOperatorDialog] = useState(false);
  // Without a configured spreadsheet (a new phone) the dialog opens by itself.
  const [sheetDialog, setSheetDialog] = useState(!app.isSheetReady);
  const navigate = (next: Screen) => { app.notify(''); setScreen(next); scroll.current?.scrollTo({ y: 0, animated: false }); };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <StatusBar style={c.isDark ? 'light' : 'dark'} />
      <TopBar onHome={() => navigate('HOME')} onOperator={() => setOperatorDialog(true)} onSheet={() => setSheetDialog(true)} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 20 }}>
          <PageHeader screen={screen} />
          <QueueBanner onConfigure={() => setSheetDialog(true)} />
          {screen === 'HOME' && <><ReaderStatus /><HomeMenu onNavigate={navigate} /></>}
          {screen === 'PACKAGING' && <PackagingScreen />}
          {screen === 'PREFORM' && <PreformScreen />}
          {screen === 'RECORDS' && <RecordsScreen onConfigure={() => setSheetDialog(true)} />}
        </ScrollView>
      </KeyboardAvoidingView>
      <BottomNavigation current={screen} onNavigate={navigate} />
      <OperatorDialog visible={operatorDialog} onClose={() => setOperatorDialog(false)} />
      {sheetDialog && <SheetSettingsDialog visible onClose={() => setSheetDialog(false)} />}
    </View>
  );
}

/** Loads the settings and the Keychain before the first screen, then starts the queue. */
function useStartup(): SheetConfig | null {
  const [config, setConfig] = useState<SheetConfig | null>(null);
  useEffect(() => {
    Promise.all([prefs.load(), SheetConfigStore.read()]).then(([, saved]) => {
      applySheetConfig(saved);
      setConfig(saved);
    }, e => {
      console.error('Startup failed', e);
      setConfig({ url: '', key: '' });
    });
  }, []);
  useEffect(() => { if (config) void queue.startSending(); }, [config]);
  return config;
}

export default function App() {
  const config = useStartup();
  const scroll = useRef<ScrollViewInstance>(null);
  const [camera, setCamera] = useState<CameraRequest | null>(null);
  const openCamera = useCallback((request: CameraRequest) => setCamera(request), []);
  return (
    <SafeAreaProvider>
      <ReaderHost />
      {config === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" /></View>
      ) : (
        <AppProvider initialConfig={config} openCamera={openCamera} scroll={scroll}>
          <Shell scroll={scroll} />
        </AppProvider>
      )}
      <CameraModal request={camera} onClose={() => setCamera(null)} />
    </SafeAreaProvider>
  );
}
