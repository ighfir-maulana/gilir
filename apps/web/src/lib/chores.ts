import {
  adjustWeekly,
  type ChoreAssignment,
  choreRecord,
  type ChoreSlot,
  compareChoreTurn,
  fitsSomewhere,
  type ForbiddenPlaces,
  PLACE_LOOKBACK,
  type WeeklyPlace,
} from '@gilir/scheduler';
import { unavailableBetween } from '@/lib/absences';
import type { Unavailability } from '@/services/api';
import type { ChoreDuty, ChoreKind, ChoreLimits, ChoreRound } from '@/services/chores';
import { addDays, formatShortDate, formatTime, formatWaDate, weekdayOf, WEEKDAYS } from './dates';
import { fillPlaceholders, type TemplateSpec } from './waTemplate';

export type RoundDates = Pick<ChoreRound, 'starts_on' | 'due_on' | 'due_time'>;

/** Sebutan tiap jenis piket di layar. */
export const CHORE_WORDS: Readonly<
  Record<ChoreKind, { title: string; tab: string; turn: string; did: string }>
> = {
  bathroom: { title: 'Kuras kamar mandi', tab: 'Kuras', turn: 'menguras', did: 'menguras' },
  weekly: {
    title: 'Bersih mingguan',
    tab: 'Bersih mingguan',
    turn: 'bersih-bersih',
    did: 'bersih-bersih',
  },
  tank: { title: 'Piket tandon', tab: 'Tandon', turn: 'tandon', did: 'piket tandon' },
  scrap: { title: 'Piket rosok', tab: 'Rosok', turn: 'rosok', did: 'piket rosok' },
};

/** Tandon dan rosok: tidak rutin; jumlah orangnya ditentukan setiap kali. */
export const isIncidental = (kind: ChoreKind) => kind === 'tank' || kind === 'scrap';

/** Rosok hanya memakai jumlah orang; yang lain dibagi per tempat. */
export const hasPlaces = (kind: ChoreKind) => kind !== 'scrap';

/** CR-13: yang ikut dibagi di jenis piket ini. */
export function participants(
  activeIds: readonly string[],
  limits: readonly ChoreLimits[],
  kind: ChoreKind,
): string[] {
  const skipping = new Set(
    limits.filter((l) => l.skip_kinds.includes(kind)).map((l) => l.student_id),
  );
  return activeIds.filter((id) => !skipping.has(id));
}

/** CR-13: area mingguan yang tidak boleh diberikan kepada tiap orang. */
export const forbiddenPlaces = (limits: readonly ChoreLimits[]): ForbiddenPlaces =>
  new Map(limits.map((l) => [l.student_id, new Set(l.avoid_places)]));

/** Piket mingguan disebut menurut harinya, mis. "Bersih Jumat". */
export function choreTitle(
  kind: ChoreKind,
  startWeekday: number | undefined,
  form: 'title' | 'tab' = 'title',
): string {
  if (kind === 'weekly' && startWeekday !== undefined) return `Bersih ${WEEKDAYS[startWeekday]}`;
  return CHORE_WORDS[kind][form];
}

/**
 * CR-04: orang yang sudah punya piket bergiliran jenis lain di rentang tanggal ini. Yang mingguan
 * tidak dihitung karena diikuti semua orang.
 */
export function busyBetween(
  rounds: readonly ChoreRound[],
  duties: readonly ChoreDuty[],
  kind: ChoreKind,
  from: string,
  to: string,
): Set<string> {
  const counts = (other: ChoreKind) => other !== kind && other !== 'weekly';
  return new Set([
    ...rounds
      .filter((r) => counts(r.kind) && r.starts_on <= to && r.due_on >= from)
      .flatMap((r) => r.slots.map((s) => s.studentId)),
    ...duties
      .filter((d) => counts(d.kind) && d.done_on >= from && d.done_on <= to)
      .map((d) => d.student_id),
  ]);
}

/** `now` dalam format `YYYY-MM-DDTHH:mm` WIB. */
export function isOverdue(round: RoundDates, now: string): boolean {
  return `${round.due_on}T${round.due_time.slice(0, 5)}` <= now;
}

export function formatDeadline(round: RoundDates): string {
  return `${formatWaDate(round.due_on)} pukul ${formatTime(round.due_time)}`;
}

export function toChoreHistory(rounds: readonly ChoreRound[]): ChoreAssignment[] {
  return rounds.flatMap((r) => r.slots.map((s) => ({ ...s, date: r.starts_on })));
}

/** Catatan per orang sebagai riwayat giliran. Tempat yang tidak diingat tidak cocok dengan apa pun. */
export function recordedHistory(duties: readonly ChoreDuty[]): ChoreAssignment[] {
  return duties.map((d) => ({
    date: d.done_on,
    placeId: d.place_id ?? '',
    studentId: d.student_id,
  }));
}

/** Hari mulai pertama setelah jadwal terakhir yang ada. */
export function nextStart(
  today: string,
  weekday: number,
  rounds: readonly Pick<ChoreRound, 'starts_on'>[],
): string {
  const last = rounds
    .map((r) => r.starts_on)
    .sort()
    .at(-1);
  let date = last !== undefined && last >= today ? addDays(last, 1) : today;
  while (weekdayOf(date) !== weekday) date = addDays(date, 1);
  return date;
}

/** Hari piket terakhir sebelum hari ini yang belum punya catatan. */
export function lastFreeDate(input: {
  today: string;
  rounds: readonly Pick<ChoreRound, 'starts_on'>[];
  settings: { start_weekday: number } | null;
}): string {
  const taken = new Set(input.rounds.map((r) => r.starts_on));
  let date = addDays(input.today, -1);
  while (weekdayOf(date) !== (input.settings?.start_weekday ?? weekdayOf(date)) || taken.has(date))
    date = addDays(date, -1);
  return date;
}

// ---------------------------------------------------------------------------
// Yang perlu dikerjakan
// ---------------------------------------------------------------------------
export type ChoreStep =
  | { kind: 'add-places' }
  | { kind: 'too-few-students'; have: number; need: number }
  | { kind: 'replace'; round: ChoreRound; placeId: string; studentId: string }
  | { kind: 'adjust'; items: readonly AdjustItem[] }
  | { kind: 'approve'; count: number }
  | { kind: 'create'; lastPlanned: string | null }
  | AdminStep;
export type AdminStep = { kind: 'add-admin'; waitingFor: string | null };

export interface AdjustItem {
  readonly round: ChoreRound;
  readonly adjustment: WeeklyAdjustment;
}

export interface WeeklyAdjustment {
  readonly slots: readonly ChoreSlot[];
  readonly removed: readonly string[];
  readonly added: readonly string[];
  /** Tercantum di area yang tidak boleh diberikan kepadanya. */
  readonly misplaced: readonly string[];
}

/** Penyesuaian susunan mingguan terhadap izin, batasan, dan daftar santri; null = sudah cocok. */
export function weeklyAdjustment(input: {
  round: ChoreRound;
  rounds: readonly ChoreRound[];
  places: readonly WeeklyPlace[];
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  forbidden?: ForbiddenPlaces | undefined;
  /** Giliran yang tercatat di luar jadwal. */
  extraHistory?: readonly ChoreAssignment[];
}): WeeklyAdjustment | null {
  const { round, forbidden } = input;
  const areas = [...new Set(round.slots.map((s) => s.placeId))];
  const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
  const listed = new Set(round.slots.map((s) => s.studentId));
  const joining = new Set(
    input.activeIds.filter((id) => !away.has(id) && fitsSomewhere(id, areas, forbidden)),
  );
  const removed = [...listed].filter((id) => !joining.has(id));
  const added = [...joining].filter((id) => !listed.has(id));
  const misplaced = round.slots
    .filter((s) => joining.has(s.studentId) && forbidden?.get(s.studentId)?.has(s.placeId))
    .map((s) => s.studentId);
  if (removed.length + added.length + misplaced.length === 0) return null;
  const slots = adjustWeekly({
    date: round.starts_on,
    slots: round.slots,
    places: input.places,
    activeStudentIds: [...joining],
    unavailableIds: away,
    ...(forbidden && { forbidden }),
    history: [...toChoreHistory(input.rounds), ...(input.extraHistory ?? [])],
  });
  return { slots, removed, added, misplaced };
}

/** Jadwal dianggap hampir habis bila tidak ada putaran baru dalam seminggu. */
const RUNNING_OUT_DAYS = 7;

export function choreSteps(input: {
  /** Area mingguan beserta kebutuhan orangnya; kosongkan untuk kuras kamar mandi. */
  weeklyPlaces?: readonly WeeklyPlace[];
  /** Tandon dan rosok tidak rutin, jadi tidak diingatkan untuk membuat jadwal. */
  incidental?: boolean;
  today: string;
  now: string;
  rounds: readonly ChoreRound[];
  placeCount: number;
  /** Yang ikut jenis piket ini, dari participants(). */
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  forbidden?: ForbiddenPlaces | undefined;
  extraHistory?: readonly ChoreAssignment[];
}): ChoreStep[] {
  const steps: ChoreStep[] = [];
  const active = new Set(input.activeIds);
  const open = input.rounds.filter((r) => !isOverdue(r, input.now));
  const adjust: AdjustItem[] = [];
  /** Penyesuaian minggu awal ikut dihitung saat menyesuaikan minggu setelahnya. */
  let rounds = input.rounds;

  for (const round of open) {
    if (input.weeklyPlaces) {
      const adjustment = weeklyAdjustment({ ...input, rounds, round, places: input.weeklyPlaces });
      if (adjustment) {
        adjust.push({ round, adjustment });
        rounds = rounds.map((r) => (r.id === round.id ? { ...r, slots: adjustment.slots } : r));
      }
      continue;
    }
    const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
    for (const { placeId, studentId } of round.slots) {
      if (away.has(studentId) || !active.has(studentId)) {
        steps.push({ kind: 'replace', round, placeId, studentId });
      }
    }
  }
  if (adjust.length > 0) steps.push({ kind: 'adjust', items: adjust });
  if (input.incidental) {
    const waiting = open.filter((r) => r.status === 'draft').length;
    return waiting > 0 ? [...steps, { kind: 'approve', count: waiting }] : steps;
  }
  if (input.placeCount === 0) steps.push({ kind: 'add-places' });
  const enough = active.size >= input.placeCount;
  if (!enough) {
    steps.push({ kind: 'too-few-students', have: active.size, need: input.placeCount });
  }
  const drafts = open.filter((r) => r.status === 'draft');
  if (drafts.length > 0) steps.push({ kind: 'approve', count: drafts.length });
  const lastPlanned = open.at(-1)?.starts_on ?? null;
  if (
    input.placeCount > 0 &&
    enough &&
    drafts.length === 0 &&
    (lastPlanned === null ||
      // Bersih mingguan biasa dibuat per minggu, jadi baru diingatkan setelah yang terakhir lewat.
      (!input.weeklyPlaces && lastPlanned < addDays(input.today, RUNNING_OUT_DAYS)))
  ) {
    steps.push({ kind: 'create', lastPlanned });
  }
  return steps;
}

/** Sie ini perlu paling sedikit dua admin yang benar-benar bisa masuk. */
export function adminStep(
  admins: readonly { name: string; hasSignedIn: boolean }[],
): AdminStep | null {
  if (admins.filter((a) => a.hasSignedIn).length >= 2) return null;
  return { kind: 'add-admin', waitingFor: admins.find((a) => !a.hasSignedIn)?.name ?? null };
}

// ---------------------------------------------------------------------------
// Mengubah susunan mingguan
// ---------------------------------------------------------------------------
export type WeeklyChange =
  | { type: 'swap'; studentId: string; withId: string }
  | { type: 'move'; studentId: string; placeId: string }
  | { type: 'remove'; studentId: string };

/** Susunan baru setelah satu perubahan. */
export function changeWeekly(
  slots: readonly ChoreSlot[],
  change: WeeklyChange,
): readonly ChoreSlot[] {
  const { studentId } = change;
  switch (change.type) {
    case 'swap':
      return slots.map((s) =>
        s.studentId === studentId
          ? { ...s, studentId: change.withId }
          : s.studentId === change.withId
            ? { ...s, studentId }
            : s,
      );
    case 'move':
      return slots.map((s) => (s.studentId === studentId ? { ...s, placeId: change.placeId } : s));
    case 'remove':
      return slots.filter((s) => s.studentId !== studentId);
  }
}

// ---------------------------------------------------------------------------
// Pengganti
// ---------------------------------------------------------------------------
export interface ReplacementOption {
  readonly studentId: string;
  readonly detail: string;
  readonly blocked: string | null;
  /** Keduanya bertukar giliran di jadwal ini (CR-03). */
  readonly later: ChoreRound | null;
}

/**
 * Urutan usulan: bertukar giliran dengan orang di jadwal terdekat, karena jumlah giliran semua
 * orang tetap sama; lalu yang paling lama belum menguras; terakhir yang sudah terjadwal lagi.
 */
export function replacementOptions(input: {
  round: ChoreRound;
  placeId: string;
  studentId: string;
  rounds: readonly ChoreRound[];
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  today: string;
  nameOf: (id: string) => string;
  /** Giliran di luar jadwal jenis ini: catatan per orang, dan rosok sebagai area mingguan (CR-12). */
  extraHistory: readonly ChoreAssignment[];
  /** CR-04: sudah punya piket lain di hari yang sama. */
  busyIds: ReadonlySet<string>;
}): ReplacementOption[] {
  const { round, placeId, studentId, nameOf } = input;
  const isPast = round.due_on < input.today;
  const others = input.rounds.filter((r) => r.id !== round.id);
  const history = [...toChoreHistory(others), ...input.extraHistory];
  const words = CHORE_WORDS[round.kind];
  const later = isPast ? [] : others.filter((r) => r.starts_on > round.starts_on);
  const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
  const scheduled = new Set(round.slots.map((s) => s.studentId));
  const canTakeLater = (r: ChoreRound) =>
    round.kind === 'bathroom' &&
    input.activeIds.includes(studentId) &&
    !r.slots.some((s) => s.studentId === studentId) &&
    !unavailableBetween(input.periods, r.starts_on, r.due_on).has(studentId);

  return input.activeIds
    .filter((id) => !scheduled.has(id))
    .map((id) => {
      const record = choreRecord(history, id, round.starts_on);
      const upcoming = later.find((r) => r.slots.some((s) => s.studentId === id)) ?? null;
      const swap = upcoming && canTakeLater(upcoming) ? upcoming : null;
      const repeats =
        hasPlaces(round.kind) && record.places.slice(0, PLACE_LOOKBACK).includes(placeId);
      const turn = record.lastDate
        ? `Terakhir ${formatShortDate(record.lastDate)}, sudah ${record.total} kali`
        : `Belum pernah ${words.did}`;
      const detail = swap
        ? `Tukar giliran: ${nameOf(studentId)} menguras ${formatShortDate(swap.starts_on)}`
        : upcoming
          ? `Sudah terjadwal ${formatShortDate(upcoming.starts_on)}`
          : turn;
      return {
        record,
        repeats,
        group: swap ? 0 : upcoming ? 2 : 1,
        order: swap?.starts_on ?? '',
        option: {
          studentId: id,
          detail: repeats ? `${detail}. Baru saja di tempat ini` : detail,
          blocked: isPast
            ? null
            : away.has(id)
              ? 'Sedang izin, cuti, atau sakit'
              : input.busyIds.has(id)
                ? 'Sudah punya piket lain di hari itu'
                : null,
          later: swap,
        },
      };
    })
    .sort(
      (a, b) =>
        a.group - b.group ||
        a.order.localeCompare(b.order) ||
        Number(a.repeats) - Number(b.repeats) ||
        compareChoreTurn(a.record, b.record) ||
        nameOf(a.option.studentId).localeCompare(nameOf(b.option.studentId), 'id'),
    )
    .map((x) => x.option);
}

// ---------------------------------------------------------------------------
// Teks WhatsApp
// ---------------------------------------------------------------------------
export const CHORE_TEMPLATE: TemplateSpec = {
  labels: { mulai: 'Hari mulai', batas: 'Batas waktu', daftar: 'Daftar tempat dan nama' },
  required: ['mulai', 'daftar'],
  starter: `Assalamu'alaikum warahmatullahi wabarakatuh

*JADWAL KURAS KAMAR MANDI*
{{mulai}}

{{daftar}}

Batas waktu: {{batas}}
Kalau berhalangan, segera hubungi sie kebersihan.`,
};

export const incidentalTemplate = (kind: ChoreKind): TemplateSpec => ({
  labels: {
    tanggal: 'Hari dan tanggal',
    daftar: hasPlaces(kind) ? 'Daftar tempat dan nama' : 'Daftar nama',
  },
  required: ['tanggal', 'daftar'],
  starter: `Assalamu'alaikum warahmatullahi wabarakatuh

*${CHORE_WORDS[kind].title.toUpperCase()}*
{{tanggal}}

{{daftar}}

Kalau berhalangan, segera hubungi sie kebersihan.`,
});

/** Area tanpa nama (rosok) ditulis sebagai daftar nama saja. */
export function renderIncidentalText(
  template: string,
  round: { starts_on: string; areas: readonly { name: string; people: readonly string[] }[] },
): string {
  return fillPlaceholders(template, {
    tanggal: formatWaDate(round.starts_on),
    daftar: round.areas
      .map((a) => [...(a.name ? [`*${a.name}:*`] : []), ...a.people].join('\n'))
      .join('\n\n'),
  });
}

export interface ChoreMessage extends RoundDates {
  readonly lines: readonly { place: string; name: string }[];
}

export const WEEKLY_TEMPLATE: TemplateSpec = {
  labels: { tanggal: 'Hari dan tanggal', daftar: 'Daftar area dan nama' },
  required: ['tanggal', 'daftar'],
  starter: `Assalamu'alaikum warahmatullahi wabarakatuh

*JADWAL BERSIH-BERSIH*
{{tanggal}}

{{daftar}}

Siapkan alatnya bersama, dan kembalikan setelah selesai.
Kalau berhalangan atau belum tercantum, segera hubungi sie kebersihan.`,
};

export interface WeeklyMessage {
  readonly starts_on: string;
  readonly areas: readonly { name: string; note: string | null; people: readonly string[] }[];
}

/** Susunan per area untuk layar dan pengumuman. */
export function groupByArea(slots: readonly ChoreSlot[]): { placeId: string; people: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const s of slots) {
    groups.set(s.placeId, [...(groups.get(s.placeId) ?? []), s.studentId]);
  }
  return [...groups].map(([placeId, people]) => ({ placeId, people }));
}

/** Satu minggu memakai teks lengkap; beberapa minggu diringkas tanpa mengulang catatannya. */
export function renderWeeklyText(template: string, rounds: readonly WeeklyMessage[]): string {
  const list = (round: WeeklyMessage, withNotes: boolean) =>
    round.areas
      .map((a) =>
        [`*${a.name}:*`, ...(withNotes && a.note ? [a.note] : []), ...a.people].join('\n'),
      )
      .join('\n\n');
  if (rounds.length === 1) {
    const round = rounds[0]!;
    return fillPlaceholders(template, {
      tanggal: formatWaDate(round.starts_on),
      daftar: list(round, true),
    });
  }
  return [
    '*JADWAL BERSIH-BERSIH*',
    ...rounds.map((r) => `*${formatWaDate(r.starts_on)}*\n\n${list(r, false)}`),
  ].join('\n\n');
}

const listOf = (round: ChoreMessage) => round.lines.map((l) => `${l.place} : ${l.name}`).join('\n');

/** Satu putaran memakai teks lengkap; beberapa putaran diringkas tanpa mengulang catatannya. */
export function renderChoreText(template: string, rounds: readonly ChoreMessage[]): string {
  if (rounds.length === 1) {
    const round = rounds[0]!;
    return fillPlaceholders(template, {
      mulai: formatWaDate(round.starts_on),
      batas: formatDeadline(round),
      daftar: listOf(round),
    });
  }
  return [
    '*JADWAL KURAS KAMAR MANDI*',
    ...rounds.map(
      (r) => `*${formatWaDate(r.starts_on)}*\nBatas waktu: ${formatDeadline(r)}\n${listOf(r)}`,
    ),
  ].join('\n\n');
}

/** Ringkasan satu baris; yang mingguan cukup jumlahnya karena pesertanya banyak. */
export function roundSummary(
  round: ChoreRound,
  data: { kind: ChoreKind; nameOf: (id: string) => string },
): string {
  if (data.kind === 'weekly') {
    return `${round.slots.length} orang di ${groupByArea(round.slots).length} area`;
  }
  return round.slots.map((s) => data.nameOf(s.studentId)).join(', ');
}
