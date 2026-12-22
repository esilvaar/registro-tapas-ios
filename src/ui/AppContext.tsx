import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollViewInstance } from 'react-native';
import { SheetConfig } from '../data/appsScriptClient';
import { Prefs, SheetConfigStore } from '../data/deviceStorage';
import { SheetApiError, SheetStatus } from '../data/records';
import { gateway, prefs, applySheetConfig } from '../data/services';
import { CameraRequest } from './components/CameraModal';

export type Notify = (text: string, isError?: boolean) => void;

/** Connection with the spreadsheet: exactly one state at a time. */
export type SheetConnection =
  | { kind: 'connecting' }
  | { kind: 'connected'; status: SheetStatus }
  | { kind: 'failed'; message: string };

export interface AppState {
  operator: string;
  updateOperator: (name: string) => void;
  sheetUrl: string;
  hasKey: boolean;
  isSheetReady: boolean;
  updateSheet: (url: string, key: string) => void;
  connection: SheetConnection;
  connect: () => void;
  message: { text: string; isError: boolean };
  notify: Notify;
  openCamera: (request: CameraRequest) => void;
  scrollToTop: () => void;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(AppContext);
  if (!state) throw new Error('useApp outside AppProvider');
  return state;
}

/**
 * Global state: operator, spreadsheet and the status line (AppViewModel.kt). The key is never exposed
 * to the screens; a blank key in the settings keeps the saved one.
 */
export function AppProvider(props: {
  initialConfig: SheetConfig; children: ReactNode; openCamera: (r: CameraRequest) => void; scroll: React.RefObject<ScrollViewInstance | null>;
}) {
  const [operator, setOperator] = useState(prefs.getString(Prefs.OPERATOR));
  const config = useRef(props.initialConfig);
  const [sheetUrl, setSheetUrl] = useState(props.initialConfig.url);
  const [hasKey, setHasKey] = useState(props.initialConfig.key !== '');
  const [connection, setConnection] = useState<SheetConnection>({ kind: 'connecting' });
  const [message, setMessage] = useState({ text: '', isError: false });

  const fetchStatus = useCallback(() => {
    gateway.status().then(
      status => setConnection({ kind: 'connected', status }),
      e => setConnection({ kind: 'failed', message: e instanceof SheetApiError ? e.message : 'error desconocido' }),
    );
  }, []);
  const connect = useCallback(() => {
    setConnection({ kind: 'connecting' });
    fetchStatus();
  }, [fetchStatus]);

  // The saved configuration was applied by the start screen (App.tsx) before the first render.
  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const value = useMemo<AppState>(() => ({
    operator,
    updateOperator: name => { setOperator(name); prefs.putString(Prefs.OPERATOR, name); },
    sheetUrl,
    hasKey,
    isSheetReady: gateway.isReady,
    updateSheet: (url, key) => {
      config.current = { url: url.trim(), key: key.trim() !== '' ? key.trim() : config.current.key };
      setSheetUrl(config.current.url);
      setHasKey(config.current.key !== '');
      void SheetConfigStore.save(config.current);
      applySheetConfig(config.current);
      connect();
    },
    connection,
    connect,
    message,
    notify: (text, isError = false) => setMessage({ text, isError }),
    openCamera: props.openCamera,
    scrollToTop: () => props.scroll.current?.scrollTo({ y: 0, animated: true }),
  }), [operator, sheetUrl, hasKey, connection, connect, message, props.openCamera, props.scroll]);

  return <AppContext.Provider value={value}>{props.children}</AppContext.Provider>;
}
