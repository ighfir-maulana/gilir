import { minCostMatching } from './matching';
import type { NightDate, Result } from './types';

/** Berubah setiap kali hasil pembagian bisa berbeda untuk masukan yang sama. */
export const CHORE_ALGORITHM_VERSION = '1.0.0';

/** CR-05: tempat yang sama tidak berulang dalam sekian giliran terakhir orang itu. */
export const PLACE_LOOKBACK = 2;

/** Satu orang mengerjakan satu tempat pada putaran yang dimulai tanggal `date`. */
export interface ChoreAssignment {
  readonly date: NightDate;
  readonly placeId: string;
  readonly studentId: string;
}

export interface ChoreSlot {
  readonly placeId: string;
  readonly studentId: string;
}

export interface ChoreRecord {
  readonly total: number;
  readonly lastDate: NightDate | null;
  /** Tempat dari yang paling baru. */
  readonly places: readonly string[];
}

export interface GenerateChoreInput {
  readonly date: NightDate;
  /** Satu orang per tempat. */
  readonly placeIds: readonly string[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  /** Riwayat jenis piket yang sama saja: tiap jenis punya antrean sendiri (CR-01). */
  readonly history: readonly ChoreAssignment[];
  readonly random: () => number;
}

export interface InsufficientStudents {
  readonly date: NightDate;
  readonly needed: number;
  readonly available: number;
}

/** Riwayat seseorang sebelum tanggal tertentu. */
export function choreRecord(
  history: readonly ChoreAssignment[],
  studentId: string,
  before: NightDate,
): ChoreRecord {
  const own = history
    .filter((h) => h.studentId === studentId && h.date < before)
    .sort((a, b) => b.date.localeCompare(a.date));
  return { total: own.length, lastDate: own[0]?.date ?? null, places: own.map((h) => h.placeId) };
}

/** CR-01: paling lama belum kebagian (belum pernah = terdepan), lalu jumlah paling sedikit. */
export function compareChoreTurn(a: ChoreRecord, b: ChoreRecord): number {
  return (a.lastDate ?? '').localeCompare(b.lastDate ?? '') || a.total - b.total;
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Hindari tempat yang baru dikerjakan; setelah itu pilih yang paling jarang ia kerjakan. */
function placeCost(record: ChoreRecord, placeId: string): number {
  const recent = record.places.slice(0, PLACE_LOOKBACK).includes(placeId);
  return (recent ? 10_000 : 0) + record.places.filter((p) => p === placeId).length;
}

/** Memilih siapa yang bertugas menurut antrean, lalu membagi tempatnya. */
export function generateChore(
  input: GenerateChoreInput,
): Result<readonly ChoreSlot[], InsufficientStudents> {
  const { date, placeIds, history, random } = input;
  const eligible = input.activeStudentIds.filter((id) => !input.unavailableIds.has(id));
  if (eligible.length < placeIds.length) {
    return {
      ok: false,
      error: { date, needed: placeIds.length, available: eligible.length },
    };
  }

  const picked = shuffle(eligible, random)
    .map((studentId) => ({ studentId, record: choreRecord(history, studentId, date) }))
    .sort((a, b) => compareChoreTurn(a.record, b.record))
    .slice(0, placeIds.length);
  const jobs = minCostMatching(
    picked.map(({ record }) => placeIds.map((place) => placeCost(record, place))),
  );
  const studentAt = new Map(jobs.map((job, i) => [placeIds[job]!, picked[i]!.studentId]));
  return {
    ok: true,
    value: placeIds.map((placeId) => ({ placeId, studentId: studentAt.get(placeId)! })),
  };
}

/** Beberapa putaran berantai: hasil putaran sebelumnya menjadi riwayat putaran berikutnya. */
export function generateChoreRange(
  input: Omit<GenerateChoreInput, 'date' | 'unavailableIds'> & {
    readonly dates: readonly NightDate[];
    readonly unavailableOn: (date: NightDate) => ReadonlySet<string>;
  },
): Result<readonly { date: NightDate; slots: readonly ChoreSlot[] }[], InsufficientStudents> {
  const history = [...input.history];
  const rounds: { date: NightDate; slots: readonly ChoreSlot[] }[] = [];
  for (const date of input.dates) {
    const result = generateChore({
      ...input,
      date,
      history,
      unavailableIds: input.unavailableOn(date),
    });
    if (!result.ok) return result;
    rounds.push({ date, slots: result.value });
    history.push(...result.value.map((slot) => ({ ...slot, date })));
  }
  return { ok: true, value: rounds };
}
