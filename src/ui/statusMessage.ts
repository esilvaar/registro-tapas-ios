import { useSyncExternalStore } from 'react';

/** The status line under the main buttons ("Leyendo la etiqueta…", "Registrado: …"). */
export interface StatusMessage {
  text: string;
  isError: boolean;
}

export type Notify = (text: string, isError?: boolean) => void;

let current: StatusMessage = { text: '', isError: false };
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const getSnapshot = () => current;

/**
 * Shows a message in the status line. It lives outside React context on purpose: a new message
 * re-renders only the status lines that show it, not every screen and form of the app.
 */
export const notify: Notify = (text, isError = false) => {
  if (current.text === text && current.isError === isError) return;
  current = { text, isError };
  listeners.forEach(l => l());
};

export function useStatusMessage(): StatusMessage {
  return useSyncExternalStore(subscribe, getSnapshot);
}
