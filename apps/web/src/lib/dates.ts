import { addDays } from '@gilir/scheduler';

const TIME_ZONE = 'Asia/Jakarta';

/** Tanggal hari ini menurut WIB, format `YYYY-MM-DD` (NFR-10). */
export function todayWib(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

/** Tanggal ISO murni ditafsirkan sebagai tanggal kalender (tanpa pergeseran zona). */
function calendarDate(night: string): Date {
  return new Date(`${night}T00:00:00Z`);
}

/** FR-5.4: "Minggu 20 Desember 2026". */
export function formatWaDate(night: string): string {
  const d = calendarDate(night);
  const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' }).format(d);
  const date = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
  return `${weekday} ${date}`;
}

/** "Min 20 Des". */
export function formatShortDate(night: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(calendarDate(night))
    .replace(',', '');
}

/** Waktu WIB sekarang, format `YYYY-MM-DDTHH:mm`, untuk dibandingkan dengan batas waktu. */
export function nowWib(now: Date = new Date()): string {
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  }).format(now);
  return `${todayWib(now)}T${time}`;
}

/** 0 = Minggu, 6 = Sabtu. */
export function weekdayOf(date: string): number {
  return calendarDate(date).getUTCDay();
}

export const WEEKDAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

/** "03.00" dari "03:00:00". */
export function formatTime(time: string): string {
  return time.slice(0, 5).replace(':', '.');
}

/** Label relatif untuk malam: "Malam ini", "Besok malam", atau tanggal. */
export function nightLabel(night: string, today: string = todayWib()): string {
  if (night === today) return 'Malam ini';
  if (night === addDays(today, 1)) return 'Besok malam';
  if (night === addDays(today, -1)) return 'Semalam';
  return formatShortDate(night);
}

export { addDays };
