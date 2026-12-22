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

/** Label relatif untuk malam: "Malam ini", "Besok malam", atau tanggal. */
export function nightLabel(night: string, today: string = todayWib()): string {
  if (night === today) return 'Malam ini';
  if (night === addDays(today, 1)) return 'Besok malam';
  if (night === addDays(today, -1)) return 'Semalam';
  return formatShortDate(night);
}

export { addDays };
