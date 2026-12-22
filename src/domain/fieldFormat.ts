import { LabelField, PreformField } from './fields';

const SIX_DIGITS = /^\d{6}$/;
const TEN_DIGITS = /^\d{10}$/;
const UP_TO_SIX_DIGITS = /^\d{1,6}$/;
const UP_TO_NINE_DIGITS = /^\d{1,9}$/;
const UP_TO_TEN_DIGITS = /^\d{1,10}$/;
const DAY_MONTH_YEAR = /^(\d{2})-(\d{2})-(\d{4})$/;

/** True if the day exists in the calendar. */
export function isExistingDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** True for an existing date written as dd-mm-yyyy (31-02-2026 is rejected). */
export function isValidDate(text: string): boolean {
  const match = DAY_MONTH_YEAR.exec(text);
  if (!match) return false;
  return isExistingDate(Number(match[3]), Number(match[2]), Number(match[1]));
}

/** Rule of a label field. Unknown fields are always valid. */
export function isValidLabelField(field: string, text: string): boolean {
  switch (field) {
    case LabelField.CODE: return SIX_DIGITS.test(text);
    case LabelField.PRODUCT: return text.trim().length > 0;
    case LabelField.ORDER:
    case LabelField.LOT: return TEN_DIGITS.test(text);
    case LabelField.DATE: return isValidDate(text);
    case LabelField.BOX: return UP_TO_TEN_DIGITS.test(text);
    case LabelField.BOX_QUANTITY: return UP_TO_NINE_DIGITS.test(text);
    default: return true;
  }
}

/** Rule of a preform field. Lot, FIFO and raw material date may be empty (a "SALDO" pallet). */
export function isValidPreformField(field: string, text: string): boolean {
  switch (field) {
    case PreformField.LOT: return text === '' || TEN_DIGITS.test(text);
    case PreformField.FIFO: return text === '' || UP_TO_SIX_DIGITS.test(text);
    case PreformField.RAW_MATERIAL_DATE: return text === '' || isValidDate(text);
    case PreformField.QUANTITY: return UP_TO_NINE_DIGITS.test(text);
    default: return text !== '';
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local dates and times of the device (not UTC), like fechas.js in the web app. */
export const LocalDates = {
  /** A date as yyyy-mm-dd. */
  iso(date: Date): string {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  },
  /** Today as yyyy-mm-dd. */
  today(): string {
    return LocalDates.iso(new Date());
  },
  /** Date [days] days ago (daysAgo(6) up to today = the last 7 days). */
  daysAgo(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return LocalDates.iso(date);
  },
  /** Current time as hh:mm. */
  currentTime(): string {
    const now = new Date();
    return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  },
  /** yyyy-mm-dd to dd-mm-yyyy; empty for an empty date. */
  isoToDayMonthYear(iso: string | null | undefined): string {
    return iso ? iso.split('-').reverse().join('-') : '';
  },
};
