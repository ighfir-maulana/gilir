import type { Shift } from '@gilir/scheduler';
import { addDays } from './dates';

/** Batas shift dalam menit sejak 21.00 WIB. Subuh Jawa Timur ±03.50–04.30; dipakai 04.15. */
const BOUNDS: readonly [Shift, number, number][] = [
  [1, 0, 150], // 21.00–23.30
  [2, 150, 300], // 23.30–02.00
  [3, 300, 435], // 02.00–Subuh (±04.15)
];

export interface NightMoment {
  /** Malam H yang sedang berlangsung (shift 2–3 setelah tengah malam tetap milik malam H). */
  readonly night: string;
  readonly shift: Shift;
  /** Posisi di dalam shift, 0–1. */
  readonly progress: number;
}

function wibParts(now: Date): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Shift yang sedang berjalan saat ini (WIB), atau null di luar jam jaga. */
export function currentMoment(now: Date = new Date()): NightMoment | null {
  const { date, minutes } = wibParts(now);
  const sinceNine = minutes >= 21 * 60 ? minutes - 21 * 60 : minutes + 3 * 60;
  const night = minutes >= 21 * 60 ? date : addDays(date, -1);
  for (const [shift, start, end] of BOUNDS) {
    if (sinceNine >= start && sinceNine < end) {
      return { night, shift, progress: (sinceNine - start) / (end - start) };
    }
  }
  return null;
}
