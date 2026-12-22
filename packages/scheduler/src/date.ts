import type { NightDate } from './types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86_400_000;

/** Memastikan string berformat `YYYY-MM-DD` dan merupakan tanggal kalender yang valid. */
export function assertNightDate(value: string): asserts value is NightDate {
  if (!ISO_DATE.test(value) || toEpochDay(value) === null) {
    throw new RangeError(`Tanggal tidak valid: "${value}" (format wajib YYYY-MM-DD)`);
  }
}

function toEpochDay(date: NightDate): number | null {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) {
    return null;
  }
  return ms / MS_PER_DAY;
}

function epochDay(date: NightDate): number {
  const day = toEpochDay(date);
  if (day === null) throw new RangeError(`Tanggal tidak valid: "${date}"`);
  return day;
}

/** Selisih hari kalender `b - a`. */
export function diffDays(a: NightDate, b: NightDate): number {
  return epochDay(b) - epochDay(a);
}

/** Menambah `n` hari kalender (boleh negatif). */
export function addDays(date: NightDate, n: number): NightDate {
  return new Date((epochDay(date) + n) * MS_PER_DAY).toISOString().slice(0, 10);
}
