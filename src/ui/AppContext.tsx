import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SheetConfig } from '../data/appsScriptClient';
import { Prefs, SheetConfigStore } from '../data/deviceStorage';
import { SheetApiError, SheetStatus } from '../data/records';
import { applySheetConfig, gateway, prefs } from '../data/services';
import type { CameraRequest } from './components/CameraModal';

/** Connection with the spreadsheet: exactly one state at a time. */
export type SheetConnection =
  | { kind: 'connecting' }
  | { kind: 'connected'; status: SheetStatus }
  | { kind: 'failed'; message: string };

export interface OperatorState {
  operator: string;
  updateOperator: (name: string) => void;
}

export interface SheetState {
  sheetUrl: string;
  hasKey: boolean;
  isSheetReady: boolean;
  updateSheet: (url: string, key: string) => void;
  connection: SheetConnection;
  connect: () => void;
}

/** Actions that open the camera and the dialogs. They never change, so their users never re-render for them. */
export interface UiActions {
  openCamera: (request: CameraRequest) => void;
  openOperatorDialog: () => void;
  openSheetDialog: () => void;
}

export type Dialog = 'operator' | 'sheet' | null;

/** Which dialog is open; read by AppDialogs (Dialogs.tsx). */
export interface DialogState {
  dialog: Dialog;
  closeDialog: () => void;
}

// Three contexts instead of one: typing the operator's name does not re-render the records list,
// and a change of connection does not re-render the forms.
const OperatorContext = createContext<OperatorState | null>(null);
const SheetContext = createContext<SheetState | null>(null);
const UiContext = createContext<UiActions | null>(null);
const DialogContext = createContext<DialogState | null>(null);

function required<T>(value: T | null, name: string): T {
  if (!value) throw new Error(`${name} outside AppProvider`);
  return value;
}

export const useOperator = () => required(useContext(OperatorContext), 'useOperator');
export const useSheet = () => required(useContext(SheetContext), 'useSheet');
export const useUi = () => required(useContext(UiContext), 'useUi');
export const useDialog = () => required(useContext(DialogContext), 'useDialog');

/**
 * Global state: operator, spreadsheet and the dialogs (AppViewModel.kt). The key is never exposed
 * to the screens; a blank key in the settings keeps the saved one.
 */
export function AppProvider(props: { initialConfig: SheetConfig; openCamera: (r: CameraRequest) => void; children: ReactNode }) {
  const [operator, setOperator] = useState(() => prefs.getString(Prefs.OPERATOR));
  const config = useRef(props.initialConfig);
  const [sheetUrl, setSheetUrl] = useState(props.initialConfig.url);
  const [hasKey, setHasKey] = useState(props.initialConfig.key !== '');
  const [connection, setConnection] = useState<SheetConnection>({ kind: 'connecting' });
  // Without a configured spreadsheet (a new phone) the settings open by themselves.
  const [dialog, setDialog] = useState<Dialog>(() => (gateway.isReady ? null : 'sheet'));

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

  // The saved configuration was applied by the root layout before the first render.
  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const updateOperator = useCallback((name: string) => {
    setOperator(name);
    prefs.putString(Prefs.OPERATOR, name);
  }, []);

  const updateSheet = useCallback((url: string, key: string) => {
    config.current = { url: url.trim(), key: key.trim() !== '' ? key.trim() : config.current.key };
    setSheetUrl(config.current.url);
    setHasKey(config.current.key !== '');
    void SheetConfigStore.save(config.current);
    applySheetConfig(config.current);
    connect();
  }, [connect]);

  const operatorState = useMemo(() => ({ operator, updateOperator }), [operator, updateOperator]);
  const sheetState = useMemo<SheetState>(() => ({
    // gateway.isReady follows sheetUrl and hasKey, which are in the dependencies.
    sheetUrl, hasKey, isSheetReady: gateway.isReady, updateSheet, connection, connect,
  }), [sheetUrl, hasKey, updateSheet, connection, connect]);
  const { openCamera } = props;
  const ui = useMemo<UiActions>(() => ({
    openCamera,
    openOperatorDialog: () => setDialog('operator'),
    openSheetDialog: () => setDialog('sheet'),
  }), [openCamera]);
  const closeDialog = useCallback(() => setDialog(null), []);
  const dialogState = useMemo(() => ({ dialog, closeDialog }), [dialog, closeDialog]);

  return (
    <UiContext.Provider value={ui}>
      <SheetContext.Provider value={sheetState}>
        <OperatorContext.Provider value={operatorState}>
          <DialogContext.Provider value={dialogState}>{props.children}</DialogContext.Provider>
        </OperatorContext.Provider>
      </SheetContext.Provider>
    </UiContext.Provider>
  );
}
