import {
  choreRecord,
  compareChoreTurn,
  placeCost,
  shuffle,
  type ChoreAssignment,
  type ChoreSlot,
  type InsufficientStudents,
} from './chores';
import { minCostMatching } from './matching';
import type { NightDate, Result } from './types';

/** Berubah setiap kali hasil pembagian bisa berbeda untuk masukan yang sama. */
export const WEEKLY_ALGORITHM_VERSION = 'weekly-2.0.0';

/** CR-05: area yang sama sebisanya tidak berulang dalam sekian kali ikut terakhir. */
export const AREA_LOOKBACK = 8;

/** CR-12: antrean rosok lebih penting daripada menghindari area yang berulang. */
const QUEUE_COST = 1_000_000;
/** CR-13: lebih mahal dari apa pun, karena area ini tidak boleh diberikan kepadanya. */
const FORBIDDEN_COST = 1_000_000_000;

export interface WeeklyPlace {
  readonly placeId: string;
  /** Jumlah orang yang biasa; disesuaikan dengan jumlah yang hadir. */
  readonly people: number;
}

/** CR-13: area yang tidak boleh diberikan kepada seseorang, menurut id santri. */
export type ForbiddenPlaces = ReadonlyMap<string, ReadonlySet<string>>;

/** Area yang tidak bisa diisi siapa pun karena semua yang tersisa tidak boleh di sana. */
export interface WeeklyShortage extends InsufficientStudents {
  readonly placeId?: string;
}

export interface GenerateWeeklyInput {
  readonly date: NightDate;
  readonly places: readonly WeeklyPlace[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  readonly forbidden?: ForbiddenPlaces;
  readonly history: readonly ChoreAssignment[];
  /** Area yang mengisi antrean rosok, dan riwayat rosok di luar jadwal mingguan. */
  readonly scrap?: {
    readonly placeIds: ReadonlySet<string>;
    readonly history: readonly ChoreAssignment[];
  };
  readonly random: () => number;
}

const indexOfMin = (values: readonly number[]) => values.indexOf(Math.min(...values));

/** Bisa ditempatkan di paling sedikit satu dari area ini. */
export function fitsSomewhere(
  studentId: string,
  placeIds: readonly string[],
  forbidden?: ForbiddenPlaces,
): boolean {
  const own = forbidden?.get(studentId);
  return !own || placeIds.some((id) => !own.has(id));
}

/**
 * CR-08: semua yang hadir ikut, jadi ukuran tiap area menyusut atau membesar sebanding dengan
 * jumlah orang yang biasa. Tiap area tetap punya paling sedikit satu orang.
 */
export function weeklySizes(places: readonly WeeklyPlace[], available: number): number[] {
  const sizes = places.map(() => 1);
  for (let left = available - places.length; left > 0; left--) {
    // Orang berikutnya masuk ke area yang paling kurang dibanding kebutuhannya.
    sizes[indexOfMin(places.map((p, i) => (sizes[i]! + 0.5) / p.people))]! += 1;
  }
  return sizes;
}

/** Membagi semua yang hadir ke area. */
export function generateWeekly(
  input: GenerateWeeklyInput,
): Result<readonly ChoreSlot[], WeeklyShortage> {
  const { date, places, history, random, forbidden } = input;
  const placeIds = places.map((p) => p.placeId);
  const eligible = shuffle(
    input.activeStudentIds.filter(
      (id) => !input.unavailableIds.has(id) && fitsSomewhere(id, placeIds, forbidden),
    ),
    random,
  );
  const shortage = { date, needed: places.length, available: eligible.length };
  if (eligible.length < places.length) return { ok: false, error: shortage };

  const isForbidden = (id: string, place: number) =>
    forbidden?.get(id)?.has(placeIds[place]!) ?? false;
  const sizes = weeklySizes(places, eligible.length);

  for (;;) {
    const scrapPeople = scrapQueue(input, eligible, sizes);
    const costs = eligible.map((id) => {
      const record = choreRecord(history, id, date);
      return placeIds.map((placeId, place) => {
        if (isForbidden(id, place)) return FORBIDDEN_COST;
        const chosen = scrapPeople.get(placeId);
        if (chosen) return chosen.has(id) ? 0 : QUEUE_COST;
        return placeCost(record, placeId, AREA_LOOKBACK);
      });
    });
    const seats = sizes.flatMap((size, place) => Array.from({ length: size }, () => place));
    const placeOf = minCostMatching(costs.map((row) => seats.map((place) => row[place]!))).map(
      (seat) => seats[seat]!,
    );

    const misplaced = placeOf.findIndex((place, i) => isForbidden(eligible[i]!, place));
    if (misplaced < 0) {
      return {
        ok: true,
        value: placeOf
          .map((place, i) => ({ place, studentId: eligible[i]! }))
          .sort((a, b) => a.place - b.place)
          .map(({ place, studentId }) => ({ placeId: placeIds[place]!, studentId })),
      };
    }
    // Terlalu banyak yang tidak boleh di area ini: tempatnya dipindah ke area yang boleh baginya.
    const from = placeOf[misplaced]!;
    if (sizes[from] === 1) return { ok: false, error: { ...shortage, placeId: placeIds[from]! } };
    const allowed = places.map((p, i) =>
      isForbidden(eligible[misplaced]!, i) ? Infinity : (sizes[i]! + 0.5) / p.people,
    );
    sizes[from]! -= 1;
    sizes[indexOfMin(allowed)]! += 1;
  }
}

/** CR-12: untuk tiap area rosok, siapa yang terdepan di antrean rosok. */
function scrapQueue(
  { scrap, history, date, places, forbidden }: GenerateWeeklyInput,
  eligible: readonly string[],
  sizes: readonly number[],
): ReadonlyMap<string, ReadonlySet<string>> {
  const chosen = new Map<string, ReadonlySet<string>>();
  if (!scrap) return chosen;
  const past = [...scrap.history, ...history.filter((h) => scrap.placeIds.has(h.placeId))];
  let queue = eligible
    .map((id) => ({ id, record: choreRecord(past, id, date) }))
    .sort((a, b) => compareChoreTurn(a.record, b.record))
    .map((x) => x.id);
  places.forEach(({ placeId }, i) => {
    if (!scrap.placeIds.has(placeId)) return;
    const people = new Set(
      queue.filter((id) => !forbidden?.get(id)?.has(placeId)).slice(0, sizes[i]),
    );
    chosen.set(placeId, people);
    queue = queue.filter((id) => !people.has(id));
  });
  return chosen;
}

/** Beberapa minggu berantai: hasil minggu sebelumnya menjadi riwayat minggu berikutnya. */
export function generateWeeklyRange(
  input: Omit<GenerateWeeklyInput, 'date' | 'unavailableIds'> & {
    readonly dates: readonly NightDate[];
    readonly unavailableOn: (date: NightDate) => ReadonlySet<string>;
  },
): Result<readonly { date: NightDate; slots: readonly ChoreSlot[] }[], WeeklyShortage> {
  const history = [...input.history];
  const rounds: { date: NightDate; slots: readonly ChoreSlot[] }[] = [];
  for (const date of input.dates) {
    const result = generateWeekly({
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

/**
 * Menyesuaikan jadwal yang sudah ada dengan perubahan sekecil mungkin: yang berhalangan
 * dikeluarkan, yang areanya kini terlarang dipindahkan, dan yang belum tercantum dimasukkan.
 */
export function adjustWeekly(input: {
  readonly date: NightDate;
  readonly slots: readonly ChoreSlot[];
  /** Kebutuhan orang per area; area yang tidak tercantum dianggap butuh satu orang. */
  readonly places: readonly WeeklyPlace[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  readonly forbidden?: ForbiddenPlaces;
  readonly history: readonly ChoreAssignment[];
}): readonly ChoreSlot[] {
  const { date, history } = input;
  const allows = (id: string, placeId: string) => !input.forbidden?.get(id)?.has(placeId);
  const joining = new Set(input.activeStudentIds.filter((id) => !input.unavailableIds.has(id)));
  const need = new Map(input.places.map((p) => [p.placeId, p.people]));
  const groups = [...new Set(input.slots.map((s) => s.placeId))].map((placeId) => ({
    placeId,
    people: need.get(placeId) ?? 1,
    members: input.slots
      .filter(
        (s) => s.placeId === placeId && joining.has(s.studentId) && allows(s.studentId, placeId),
      )
      .map((s) => s.studentId),
  }));
  const fullness = (g: (typeof groups)[number]) => g.members.length / g.people;
  const costFor = (id: string, placeId: string) =>
    placeCost(choreRecord(history, id, date), placeId, AREA_LOOKBACK);

  const placed = new Set(groups.flatMap((g) => g.members));
  for (const id of [...joining].filter((x) => !placed.has(x))) {
    const [target] = groups
      .filter((g) => allows(id, g.placeId))
      .sort(
        (a, b) =>
          Number(a.members.length > 0) - Number(b.members.length > 0) ||
          Number(isRecentArea(history, id, a.placeId, date)) -
            Number(isRecentArea(history, id, b.placeId, date)) ||
          (a.members.length + 0.5) / a.people - (b.members.length + 0.5) / b.people ||
          costFor(id, a.placeId) - costFor(id, b.placeId),
      );
    target?.members.push(id);
  }

  for (const empty of groups.filter((g) => g.members.length === 0)) {
    const canMove = (g: (typeof groups)[number]) =>
      g.members.filter((id) => allows(id, empty.placeId));
    const [donor] = groups
      .filter((g) => g.members.length > 1 && canMove(g).length > 0)
      .sort((a, b) => fullness(b) - fullness(a) || b.members.length - a.members.length);
    if (!donor) continue;
    const [moved] = canMove(donor).sort(
      (a, b) => costFor(a, empty.placeId) - costFor(b, empty.placeId),
    );
    donor.members.splice(donor.members.indexOf(moved!), 1);
    empty.members.push(moved!);
  }

  return groups.flatMap((g) => g.members.map((studentId) => ({ placeId: g.placeId, studentId })));
}

/** Area ini masih termasuk yang baru dikerjakan orang itu (CR-05). */
export function isRecentArea(
  history: readonly ChoreAssignment[],
  studentId: string,
  placeId: string,
  before: NightDate,
): boolean {
  return choreRecord(history, studentId, before).places.slice(0, AREA_LOOKBACK).includes(placeId);
}
