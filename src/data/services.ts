import * as Crypto from 'expo-crypto';
import { AppsScriptClient, SheetConfig } from './appsScriptClient';
import { FileQueueStorage, KeyValueStore } from './deviceStorage';
import { Json, SheetApiError, SheetKey } from './records';
import { SubmissionQueue } from './submissionQueue';

/**
 * Creates and holds the app services once (service locator), like AppServices.kt of the Android app.
 * The screens use [gateway], [queue] and [findDuplicate] without knowing how they are built.
 */
let sheetConfig: SheetConfig = { url: '', key: '' };

export const prefs = new KeyValueStore();
export const gateway = new AppsScriptClient(() => sheetConfig);

export const queue = new SubmissionQueue({
  storage: new FileQueueStorage(),
  uploader: gateway,
  newId: () => Crypto.randomUUID(),
});

export function applySheetConfig(config: SheetConfig) {
  sheetConfig = { url: config.url.trim(), key: config.key.trim() };
  void queue.retryNow();
}

/**
 * Latest record with that lot and box: the phone queue first, then the spreadsheet. Without a connection
 * the remote check is skipped (null), so saving still works offline.
 */
export async function findDuplicate(sheet: SheetKey, lot: string, box: string): Promise<Json | null> {
  const local = await queue.findLatest(sheet, lot, box);
  if (local) return local;
  try {
    return await gateway.findDuplicate(sheet, lot, box);
  } catch (e) {
    if (e instanceof SheetApiError) return null;
    throw e;
  }
}
