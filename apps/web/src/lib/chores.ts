import {
  adjustWeekly,
  type ChoreAssignment,
  choreRecord,
  compareChoreTurn,
  PLACE_LOOKBACK,
  type WeeklyAssignment,
  type WeeklyPlace,
  type WeeklySlot,
} from '@gilir/scheduler';
import { unavailableBetween } from '@/lib/absences';
import type { Unavailability } from '@/services/api';
import type { ChoreDuty, ChoreKind, ChoreRound } from '@/services/chores';
import { addDays, formatShortDate, formatTime, formatWaDate, weekdayOf, WEEKDAYS } from './dates';
import { fillPlaceholders, type TemplateSpec } from './waTemplate';

export type RoundDates = Pick<ChoreRound, 'starts_on' | 'due_on' | 'due_time'>;

/** Sebutan tiap jenis piket di layar. */
export const CHORE_WORDS: Readonly<
  Record<ChoreKind, { title: string; tab: string; turn: string; did: string }>
> = {
  bathroom: { title: 'Kuras kamar mandi', tab: 'Kuras', turn: 'menguras', did: 'menguras' },
  weekly: { title: 'Bersih mingguan', tab: 'Bersih mingguan', turn: 'PJ', did: 'menjadi PJ' },
  tank: { title: 'Piket tandon', tab: 'Tandon', turn: 'tandon', did: 'piket tandon' },
  scrap: { title: 'Piket rosok', tab: 'Rosok', turn: 'rosok', did: 'piket rosok' },
};

/** Tandon dan rosok: tidak rutin; tempat dan jumlah orangnya ditentukan setiap kali. */
export const isIncidental = (kind: ChoreKind) => kind === 'tank' || kind === 'scrap';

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

export function toChoreHistory(rounds: readonly ChoreRound[]): WeeklyAssignment[] {
  return rounds.flatMap((r) => r.slots.map((s) => ({ ...s, date: r.starts_on })));
}

/** Catatan per orang sebagai riwayat giliran. Tempat yang tidak diingat tidak cocok dengan apa pun. */
export function recordedHistory(duties: readonly ChoreDuty[]): WeeklyAssignment[] {
  return duties.map((d) => ({
    date: d.done_on,
    placeId: d.place_id ?? '',
    studentId: d.student_id,
    isLead: d.is_lead,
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
  readonly slots: readonly WeeklySlot[];
  readonly removed: readonly string[];
  readonly added: readonly string[];
}

/** Penyesuaian susunan mingguan terhadap izin dan daftar santri terbaru; null = sudah cocok. */
export function weeklyAdjustment(input: {
  round: ChoreRound;
  rounds: readonly ChoreRound[];
  places: readonly WeeklyPlace[];
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  /** Giliran yang tercatat di luar jadwal. */
  extraHistory?: readonly WeeklyAssignment[];
}): WeeklyAdjustment | null {
  const { round } = input;
  const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
  const listed = new Set(round.slots.map((s) => s.studentId));
  const joining = new Set(input.activeIds.filter((id) => !away.has(id)));
  const removed = [...listed].filter((id) => !joining.has(id));
  const added = [...joining].filter((id) => !listed.has(id));
  if (removed.length === 0 && added.length === 0) return null;
  const slots = adjustWeekly({
    date: round.starts_on,
    slots: round.slots,
    places: input.places,
    activeStudentIds: input.activeIds,
    unavailableIds: away,
    history: [...toChoreHistory(input.rounds), ...(input.extraHistory ?? [])],
  });
  return { slots, removed, added };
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
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  extraHistory?: readonly WeeklyAssignment[];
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
  | { type: 'lead'; studentId: string }
  | { type: 'remove'; studentId: string };

/** Susunan baru setelah satu perubahan. Area yang kehilangan PJ mendapat PJ dari anggotanya. */
export function changeWeekly(input: {
  slots: readonly WeeklySlot[];
  date: string;
  history: readonly WeeklyAssignment[];
  change: WeeklyChange;
}): readonly WeeklySlot[] {
  const { slots, change } = input;
  const own = slots.find((s) => s.studentId === change.studentId);
  if (!own) return slots;
  switch (change.type) {
    case 'swap':
      return slots.map((s) =>
        s.studentId === change.studentId
          ? { ...s, studentId: change.withId }
          : s.studentId === change.withId
            ? { ...s, studentId: change.studentId }
            : s,
      );
    case 'lead':
      return slots.map((s) =>
        s.placeId === own.placeId ? { ...s, isLead: s.studentId === change.studentId } : s,
      );
    case 'move':
    case 'remove': {
      const changed =
        change.type === 'remove'
          ? slots.filter((s) => s !== own)
          : slots.map((s) => (s === own ? { ...s, placeId: change.placeId, isLead: false } : s));
      return adjustWeekly({
        date: input.date,
        slots: changed,
        places: [],
        activeStudentIds: changed.map((s) => s.studentId),
        unavailableIds: new Set(),
        history: input.history,
      });
    }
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
      const repeats = record.places.slice(0, PLACE_LOOKBACK).includes(placeId);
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
  labels: { tanggal: 'Hari dan tanggal', daftar: 'Daftar tempat dan nama' },
  required: ['tanggal', 'daftar'],
  starter: `Assalamu'alaikum warahmatullahi wabarakatuh

*${CHORE_WORDS[kind].title.toUpperCase()}*
{{tanggal}}

{{daftar}}

Kalau berhalangan, segera hubungi sie kebersihan.`,
});

export function renderIncidentalText(
  template: string,
  round: { starts_on: string; areas: readonly { name: string; people: readonly string[] }[] },
): string {
  return fillPlaceholders(template, {
    tanggal: formatWaDate(round.starts_on),
    daftar: round.areas.map((a) => [`*${a.name}:*`, ...a.people].join('\n')).join('\n\n'),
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

Nama yang ditebalkan adalah PJ. PJ mengatur anggotanya, menyiapkan alat, dan mengembalikannya setelah selesai.
Kalau berhalangan atau belum tercantum, segera hubungi sie kebersihan.`,
};

export interface WeeklyMessage {
  readonly starts_on: string;
  readonly areas: readonly { name: string; note: string | null; people: readonly string[] }[];
}

/** Susunan per area untuk layar dan pengumuman; PJ selalu di urutan pertama. */
export function groupByArea(slots: readonly WeeklySlot[]): { placeId: string; people: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const s of slots) {
    const people = groups.get(s.placeId) ?? [];
    groups.set(s.placeId, s.isLead ? [s.studentId, ...people] : [...people, s.studentId]);
  }
  return [...groups].map(([placeId, people]) => ({ placeId, people }));
}

/** Satu minggu memakai teks lengkap; beberapa minggu diringkas tanpa mengulang catatannya. */
export function renderWeeklyText(template: string, rounds: readonly WeeklyMessage[]): string {
  const list = (round: WeeklyMessage, withNotes: boolean) =>
    round.areas
      .map((a) =>
        [
          `*${a.name}:*`,
          ...(withNotes && a.note ? [a.note] : []),
          `*${a.people[0]}*`,
          ...a.people.slice(1),
        ].join('\n'),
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

/** Ringkasan satu baris; yang mingguan cukup menyebut PJ karena pesertanya banyak. */
export function roundSummary(
  round: ChoreRound,
  data: { kind: ChoreKind; nameOf: (id: string) => string },
): string {
  if (data.kind !== 'weekly') return round.slots.map((s) => data.nameOf(s.studentId)).join(', ');
  const leads = round.slots.filter((s) => s.isLead).map((s) => data.nameOf(s.studentId));
  return `${round.slots.length} orang. PJ: ${leads.join(', ')}`;
}
