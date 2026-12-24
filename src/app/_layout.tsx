import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SheetConfig } from '../data/appsScriptClient';
import { SheetConfigStore } from '../data/deviceStorage';
import { applySheetConfig, prefs, queue } from '../data/services';
import { ReaderHost } from '../reader/readerBridge';
import { AppProvider } from '../ui/AppContext';
import { CameraModal, CameraRequest } from '../ui/components/CameraModal';
import { AppDialogs } from '../ui/Dialogs';
import { useColors } from '../ui/theme';

export { ErrorBoundary } from '../ui/ErrorScreen';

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

/** Root of the app: the hidden reader, the global state, the camera and the tab navigator. */
export default function RootLayout() {
  const c = useColors();
  const config = useStartup();
  const [camera, setCamera] = useState<CameraRequest | null>(null);
  const openCamera = useCallback((request: CameraRequest) => setCamera(request), []);
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <StatusBar style={c.isDark ? 'light' : 'dark'} />
      {/* The reader starts loading its models while the settings load. */}
      <ReaderHost />
      {config === null ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={c.primary} /></View>
      ) : (
        <AppProvider initialConfig={config} openCamera={openCamera}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
            <Stack.Screen name="(tabs)" />
          </Stack>
          <AppDialogs />
        </AppProvider>
      )}
      <CameraModal request={camera} onClose={() => setCamera(null)} />
    </View>
  );
}
