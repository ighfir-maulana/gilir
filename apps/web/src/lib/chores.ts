import {
  choreRecord,
  compareChoreTurn,
  PLACE_LOOKBACK,
  type ChoreAssignment,
} from '@gilir/scheduler';
import { unavailableBetween, type Unavailability } from '@/services/api';
import type { ChoreRound } from '@/services/chores';
import { addDays, formatShortDate, formatTime, formatWaDate, weekdayOf } from './dates';
import { fillPlaceholders, type TemplateSpec } from './waTemplate';

export type RoundDates = Pick<ChoreRound, 'starts_on' | 'due_on' | 'due_time'>;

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

// ---------------------------------------------------------------------------
// Yang perlu dikerjakan
// ---------------------------------------------------------------------------
export type ChoreStep =
  | { kind: 'add-places' }
  | { kind: 'too-few-students'; have: number; need: number }
  | { kind: 'replace'; round: ChoreRound; placeId: string; studentId: string }
  | { kind: 'approve'; count: number }
  | { kind: 'create'; lastPlanned: string | null }
  | { kind: 'add-admin'; waitingFor: string | null };

/** Jadwal dianggap hampir habis bila tidak ada putaran baru dalam seminggu. */
const RUNNING_OUT_DAYS = 7;

export function choreSteps(input: {
  today: string;
  now: string;
  rounds: readonly ChoreRound[];
  placeCount: number;
  activeIds: readonly string[];
  periods: readonly Unavailability[];
  admins: readonly { name: string; hasSignedIn: boolean }[] | null;
}): ChoreStep[] {
  const steps: ChoreStep[] = [];
  const active = new Set(input.activeIds);
  const open = input.rounds.filter((r) => !isOverdue(r, input.now));

  for (const round of open) {
    const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
    for (const { placeId, studentId } of round.slots) {
      if (away.has(studentId) || !active.has(studentId)) {
        steps.push({ kind: 'replace', round, placeId, studentId });
      }
    }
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
    (lastPlanned === null || lastPlanned < addDays(input.today, RUNNING_OUT_DAYS))
  ) {
    steps.push({ kind: 'create', lastPlanned });
  }
  if (input.admins && input.admins.filter((a) => a.hasSignedIn).length < 2) {
    const waitingFor = input.admins.find((a) => !a.hasSignedIn)?.name ?? null;
    steps.push({ kind: 'add-admin', waitingFor });
  }
  return steps;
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
}): ReplacementOption[] {
  const { round, placeId, studentId, nameOf } = input;
  const isPast = round.due_on < input.today;
  const others = input.rounds.filter((r) => r.id !== round.id);
  const history = toChoreHistory(others);
  const later = isPast ? [] : others.filter((r) => r.starts_on > round.starts_on);
  const away = unavailableBetween(input.periods, round.starts_on, round.due_on);
  const scheduled = new Set(round.slots.map((s) => s.studentId));
  const canTakeLater = (r: ChoreRound) =>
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
        : 'Belum pernah menguras';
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
          detail: repeats ? `${detail}. Baru saja menguras tempat ini` : detail,
          blocked: !isPast && away.has(id) ? 'Sedang izin, cuti, atau sakit' : null,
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

export interface ChoreMessage extends RoundDates {
  readonly lines: readonly { place: string; name: string }[];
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
