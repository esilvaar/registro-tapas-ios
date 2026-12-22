/**
 * Which addresses the app talks to. Only the Web App of Apps Script is accepted, so the key and the
 * records cannot end up on another server through a QR code or a mistyped URL.
 */

interface ParsedUrl {
  scheme: string;
  userInfo: string;
  host: string;
  port: string;
  path: string;
}

/** Small URL parser (React Native's URL class is incomplete in some versions). */
function parse(url: string): ParsedUrl | null {
  const match = /^([a-z][a-z0-9+.-]*):\/\/(?:([^@/?#]*)@)?([^:/?#]*)(?::(\d*))?([^?#]*)/i.exec(url);
  if (!match) return null;
  return {
    scheme: match[1].toLowerCase(), userInfo: match[2] ?? '', host: match[3].toLowerCase(),
    port: match[4] ?? '', path: match[5] ?? '',
  };
}

export function isWebAppUrl(url: string): boolean {
  const uri = parse(url.trim());
  if (!uri || /\s/.test(url.trim())) return false;
  return uri.scheme === 'https' && uri.host === 'script.google.com' && uri.port === '' &&
    uri.userInfo === '' && uri.path.startsWith('/macros/') && uri.path.endsWith('/exec');
}

/** Apps Script answers POST requests with a redirect: it is only accepted if it goes to Google. */
export function isTrustedRedirect(url: string): boolean {
  const uri = parse(url);
  if (!uri || uri.scheme !== 'https') return false;
  return uri.host === 'script.googleusercontent.com' || uri.host === 'script.google.com';
}

/**
 * Reads a QR code: the URL, the key, or both separated by a line break, a space or "|".
 * Returns null for what is missing.
 */
export function parseQr(text: string): { url: string | null; key: string | null } {
  const parts = text.trim().split(/[\s|]+/).filter(p => p !== '');
  return {
    url: parts.find(p => p.startsWith('https://')) ?? null,
    key: parts.find(p => !p.startsWith('https://')) ?? null,
  };
}

/** Empty when the settings can be saved. */
export function sheetSettingsProblem(url: string, key: string, hasKey: boolean): string {
  if (!isWebAppUrl(url)) return 'La URL debe ser la de un Web App de Apps Script: https://script.google.com/macros/s/…/exec';
  if (key.trim() === '' && !hasKey) return 'Falta la clave.';
  return '';
}
