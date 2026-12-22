import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { SheetConfig } from './appsScriptClient';
import { optionListsFromJson, Json } from './records';
import { QueueItem, QueueStorage } from './submissionQueue';
import { DEFAULT_OPTION_LISTS, OptionLists } from '../domain/preformSimulator';

/** Names of the app preferences (the same ones as the Android app). */
export const Prefs = {
  OPERATOR: 'operador',
  RECORDS_TAB: 'registros',
  SHIFT: 'turno',
  PRODUCT_FORMAT: 'formato_producir',
  OPTION_LISTS: 'listas',
} as const;

const PREFIX = 'zebra.';

/**
 * Text settings of the app. They are loaded once at start, so reading is synchronous like
 * SharedPreferences; every change is written to AsyncStorage in the background.
 */
export class KeyValueStore {
  private values = new Map<string, string>();

  async load(): Promise<void> {
    const keys = Object.values(Prefs).map(k => PREFIX + k);
    const pairs = await AsyncStorage.multiGet(keys);
    pairs.forEach(([k, v]) => { if (v !== null) this.values.set(k.slice(PREFIX.length), v); });
  }

  getString(key: string, fallback = ''): string {
    return this.values.get(key) ?? fallback;
  }

  putString(key: string, value: string): void {
    this.values.set(key, value);
    AsyncStorage.setItem(PREFIX + key, value).catch(e => console.warn(`Could not save the setting ${key}`, e));
  }
}

/** Option lists of the "Listas" sheet, kept on the device to work without a connection. */
export class OptionListStore {
  constructor(private readonly store: KeyValueStore) {}

  load(): OptionLists {
    const saved = this.store.getString(Prefs.OPTION_LISTS);
    if (!saved) return DEFAULT_OPTION_LISTS;
    try {
      return optionListsFromJson(JSON.parse(saved) as Json);
    } catch (e) {
      console.warn('Stored option lists are damaged; using the defaults', e);
      return DEFAULT_OPTION_LISTS;
    }
  }

  save(lists: Json): void {
    this.store.putString(Prefs.OPTION_LISTS, JSON.stringify(lists));
  }
}

const URL_KEY = 'planilla_url';
const SECRET_KEY = 'planilla_clave';
/** Only readable while the phone is unlocked and never copied to backups or another phone. */
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/**
 * Web App URL and key, stored in the iOS Keychain (encrypted by the phone hardware, like the Android
 * Keystore). The app carries no URL or key: each phone is configured once.
 */
export const SheetConfigStore = {
  async read(): Promise<SheetConfig> {
    try {
      const [url, key] = await Promise.all([
        SecureStore.getItemAsync(URL_KEY, SECURE_OPTIONS), SecureStore.getItemAsync(SECRET_KEY, SECURE_OPTIONS),
      ]);
      return { url: url ?? '', key: key ?? '' };
    } catch (e) {
      console.warn('The stored spreadsheet settings cannot be read on this phone', e);
      return { url: '', key: '' };
    }
  },

  async save(config: SheetConfig): Promise<void> {
    await SecureStore.setItemAsync(URL_KEY, config.url.trim(), SECURE_OPTIONS);
    await SecureStore.setItemAsync(SECRET_KEY, config.key.trim(), SECURE_OPTIONS);
  },
};

/** The queue file (cola.json). A damaged file is kept aside instead of being lost silently. */
export class FileQueueStorage implements QueueStorage {
  private readonly file = new File(Paths.document, 'cola.json');

  async load(): Promise<QueueItem[]> {
    if (!this.file.exists) return [];
    try {
      const items = JSON.parse(await this.file.text()) as unknown;
      if (!Array.isArray(items)) throw new Error('cola.json is not a list');
      return items as QueueItem[];
    } catch (e) {
      console.error('The queue file is damaged; keeping a copy as cola.danada.json', e);
      await this.keepDamagedCopy();
      return [];
    }
  }

  /** Writes to a temporary file and moves it over the queue, so a crash never leaves half a file. */
  async save(items: QueueItem[]): Promise<void> {
    const temp = new File(Paths.document, 'cola.tmp');
    if (!temp.exists) temp.create();
    await temp.write(JSON.stringify(items));
    await temp.move(this.file, { overwrite: true });
  }

  private async keepDamagedCopy() {
    try {
      await this.file.copy(new File(Paths.document, 'cola.danada.json'), { overwrite: true });
    } catch (e) {
      console.error('Could not keep a copy of the damaged queue file', e);
    }
  }
}
