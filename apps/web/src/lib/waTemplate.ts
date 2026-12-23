import type { Shift } from '@gilir/scheduler';
import { formatWaDate } from './dates';

export interface NightForMessage {
  readonly night: string;
  /** Nama panggilan per shift, urut slot. */
  readonly shifts: Readonly<Record<Shift, readonly string[]>>;
}

export interface ShiftTimes {
  readonly 1: string;
  readonly 2: string;
  readonly 3: string;
}

/**
 * FR-5.1: mengganti placeholder `{{nama}}` di template. Placeholder tak dikenal dibiarkan apa adanya
 * agar kesalahan ketik terlihat oleh pengurus, bukan hilang diam-diam.
 * Teks Arab dan format WhatsApp tidak disentuh (FR-5.5).
 */
export function renderTemplate(body: string, night: NightForMessage, times: ShiftTimes): string {
  const values: Record<string, string> = {
    hari_tanggal: formatWaDate(night.night),
    shift1: night.shifts[1].join(' & '),
    shift2: night.shifts[2].join(' & '),
    shift3: night.shifts[3].join(' & '),
    jam_shift1: times[1],
    jam_shift2: times[2],
    jam_shift3: times[3],
  };
  return fillPlaceholders(body, values);
}

export function fillPlaceholders(body: string, values: Readonly<Record<string, string>>): string {
  return body.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (match, key: string) => values[key] ?? match);
}

/** FR-5.6: beberapa malam diringkas jadi satu pesan, tanpa mengulang catatan yang sama. */
export function renderSummary(nights: readonly NightForMessage[], times: ShiftTimes): string {
  const blocks = nights.map((n) =>
    [
      `*${formatWaDate(n.night)}*`,
      ...([1, 2, 3] as const).map((s) => `Shift ${s} (${times[s]}): ${n.shifts[s].join(' & ')}`),
    ].join('\n'),
  );
  return ['*JADWAL JAGA MALAM DAN PARKIR*', ...blocks].join('\n\n');
}

/** Kata yang diganti otomatis, dengan nama yang dipahami pengurus. */
export const PLACEHOLDER_LABELS = {
  hari_tanggal: 'Hari dan tanggal',
  shift1: 'Nama Shift 1',
  shift2: 'Nama Shift 2',
  shift3: 'Nama Shift 3',
  jam_shift1: 'Jam Shift 1',
  jam_shift2: 'Jam Shift 2',
  jam_shift3: 'Jam Shift 3',
} as const;

/** Titik awal bagi pondok yang belum punya teks; sengaja umum dan boleh diubah semuanya. */
export const STARTER_TEMPLATE = `Assalamu'alaikum warahmatullahi wabarakatuh

*JADWAL JAGA MALAM*
{{hari_tanggal}}

*Shift 1* ({{jam_shift1}})
{{shift1}}

*Shift 2* ({{jam_shift2}})
{{shift2}}

*Shift 3* ({{jam_shift3}})
{{shift3}}

Mohon hadir tepat waktu. Kalau berhalangan, segera hubungi pengurus.`;

/** Tanpa ini pengumuman terkirim tanpa tanggal atau nama yang jaga. */
const REQUIRED = ['hari_tanggal', 'shift1', 'shift2', 'shift3'] as const;

/** Bagian otomatis yang dikenal satu macam pengumuman. */
export interface TemplateSpec {
  readonly labels: Readonly<Record<string, string>>;
  readonly required: readonly string[];
  readonly starter: string;
}

export const NIGHT_TEMPLATE: TemplateSpec = {
  labels: PLACEHOLDER_LABELS,
  required: REQUIRED,
  starter: STARTER_TEMPLATE,
};

export function missingPlaceholders(body: string, spec: TemplateSpec = NIGHT_TEMPLATE): string[] {
  const found = new Set(placeholdersIn(body));
  return spec.required.filter((p) => !found.has(p));
}

function placeholdersIn(body: string): string[] {
  return [...body.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/g)].map((m) => m[1]!);
}

/** Placeholder di template yang tidak dikenal (untuk peringatan di editor). */
export function unknownPlaceholders(body: string, spec: TemplateSpec = NIGHT_TEMPLATE): string[] {
  return [...new Set(placeholdersIn(body).filter((k) => !(k in spec.labels)))];
}

/** Salin ke clipboard; mengembalikan false bila tidak didukung (FR-5.3 fallback manual). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard || !window.isSecureContext) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
