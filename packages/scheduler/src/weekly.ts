import {
  choreRecord,
  compareChoreTurn,
  PLACE_LOOKBACK,
  placeCost,
  shuffle,
  type ChoreAssignment,
  type ChoreSlot,
  type InsufficientStudents,
} from './chores';
import { minCostMatching } from './matching';
import type { NightDate, Result } from './types';

/** Berubah setiap kali hasil pembagian bisa berbeda untuk masukan yang sama. */
export const WEEKLY_ALGORITHM_VERSION = 'weekly-1.1.0';

/** CR-06: teman sekelompok sebisanya tidak sama dalam sekian minggu terakhir. */
export const MATE_LOOKBACK = 2;

const MATE_COST = 100;
/** CR-12: area rosok diisi menurut antrean rosok, bukan menurut giliran area. */
const QUEUE_COST = 5_000;
/** Lebih mahal dari apa pun: PJ hanya boleh mengisi tempat PJ, dan sebaliknya. */
const ROLE_COST = 1_000_000;
const RESTARTS = 8;

export interface WeeklyPlace {
  readonly placeId: string;
  /** Jumlah orang yang biasa; disesuaikan dengan jumlah yang hadir. */
  readonly people: number;
}

export interface WeeklySlot extends ChoreSlot {
  /** CR-07: penanggung jawab (PJ), tepat satu di tiap area. */
  readonly isLead: boolean;
}

export interface WeeklyAssignment extends ChoreAssignment {
  readonly isLead: boolean;
}

export interface GenerateWeeklyInput {
  readonly date: NightDate;
  readonly places: readonly WeeklyPlace[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  readonly history: readonly WeeklyAssignment[];
  /** Area yang mengisi antrean rosok, dan riwayat rosok di luar jadwal mingguan. */
  readonly scrap?: {
    readonly placeIds: ReadonlySet<string>;
    readonly history: readonly ChoreAssignment[];
  };
  readonly random: () => number;
}

const indexOfMin = (values: readonly number[]) => values.indexOf(Math.min(...values));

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

/** CR-07: antrean PJ dihitung sendiri; yang paling lama belum menjadi PJ didahulukan. */
function byLeadTurn(history: readonly WeeklyAssignment[], ids: readonly string[], date: NightDate) {
  const leading = history.filter((h) => h.isLead);
  return ids
    .map((id) => ({ id, record: choreRecord(leading, id, date) }))
    .sort((a, b) => compareChoreTurn(a.record, b.record))
    .map((x) => x.id);
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Pasangan yang sekelompok dalam beberapa minggu terakhir, beserta berapa kali. */
export function recentMates(
  history: readonly WeeklyAssignment[],
  before: NightDate,
): ReadonlyMap<string, number> {
  const past = history.filter((h) => h.date < before);
  const dates = [...new Set(past.map((h) => h.date))].sort().slice(-MATE_LOOKBACK);
  const groups = new Map<string, string[]>();
  for (const h of past) {
    if (!dates.includes(h.date)) continue;
    const key = `${h.date}|${h.placeId}`;
    groups.set(key, [...(groups.get(key) ?? []), h.studentId]);
  }
  const mates = new Map<string, number>();
  for (const members of groups.values()) {
    members.forEach((a, i) =>
      members.slice(i + 1).forEach((b) => {
        const key = pairKey(a, b);
        mates.set(key, (mates.get(key) ?? 0) + 1);
      }),
    );
  }
  return mates;
}

/** Memilih PJ menurut antreannya, lalu membagi semua orang ke area. */
export function generateWeekly(
  input: GenerateWeeklyInput,
): Result<readonly WeeklySlot[], InsufficientStudents> {
  const { date, places, history, random } = input;
  const eligible = input.activeStudentIds.filter((id) => !input.unavailableIds.has(id));
  if (eligible.length < places.length) {
    return { ok: false, error: { date, needed: places.length, available: eligible.length } };
  }

  const leads = new Set(
    byLeadTurn(history, shuffle(eligible, random), date).slice(0, places.length),
  );
  const sizes = weeklySizes(places, eligible.length);
  const seats = sizes.flatMap((size, place) =>
    Array.from({ length: size }, (_, i) => ({ place, isLead: i === 0 })),
  );
  const costOf = new Map(
    eligible.map((id) => {
      const record = choreRecord(history, id, date);
      return [id, places.map((p) => placeCost(record, p.placeId))];
    }),
  );
  if (input.scrap) preferScrapQueue(input.scrap, { ...input, eligible, leads, sizes, costOf });
  const mates = recentMates(history, date);

  let best: { cost: number; people: string[]; seatOf: number[] } | null = null;
  for (let attempt = 0; attempt < RESTARTS && best?.cost !== 0; attempt++) {
    const people = shuffle(eligible, random);
    const seatOf = minCostMatching(
      people.map((id) =>
        seats.map((s) => costOf.get(id)![s.place]! + (s.isLead === leads.has(id) ? 0 : ROLE_COST)),
      ),
    );
    const cost = separateMates(people, seatOf, seats, costOf, mates);
    if (!best || cost < best.cost) best = { cost, people, seatOf };
  }

  const { people, seatOf } = best!;
  const order = seatOf.map((seat, i) => ({ seat, id: people[i]! })).sort((a, b) => a.seat - b.seat);
  return {
    ok: true,
    value: order.map(({ seat, id }) => ({
      placeId: places[seats[seat]!.place]!.placeId,
      studentId: id,
      isLead: seats[seat]!.isLead,
    })),
  };
}

/** CR-12: hanya yang terdepan di antrean rosok yang murah ditempatkan di area rosok. */
function preferScrapQueue(
  scrap: NonNullable<GenerateWeeklyInput['scrap']>,
  context: {
    date: NightDate;
    places: readonly WeeklyPlace[];
    history: readonly WeeklyAssignment[];
    random: () => number;
    eligible: readonly string[];
    leads: ReadonlySet<string>;
    sizes: readonly number[];
    costOf: ReadonlyMap<string, number[]>;
  },
) {
  const { date, leads, costOf } = context;
  const past = [...scrap.history, ...context.history.filter((h) => scrap.placeIds.has(h.placeId))];
  const queue = shuffle(context.eligible, context.random)
    .map((id) => ({ id, record: choreRecord(past, id, date) }))
    .sort((a, b) => compareChoreTurn(a.record, b.record))
    .map((x) => x.id);
  context.places.forEach((place, index) => {
    if (!scrap.placeIds.has(place.placeId)) return;
    const chosen = new Set([
      ...queue.filter((id) => leads.has(id)).slice(0, 1),
      ...queue.filter((id) => !leads.has(id)).slice(0, context.sizes[index]! - 1),
    ]);
    for (const [id, costs] of costOf) costs[index] = chosen.has(id) ? 0 : QUEUE_COST;
  });
}

/** Menukar dua orang berperan sama selama total biayanya turun. Mengubah `seatOf` di tempat. */
function separateMates(
  people: readonly string[],
  seatOf: number[],
  seats: readonly { place: number; isLead: boolean }[],
  costOf: ReadonlyMap<string, readonly number[]>,
  mates: ReadonlyMap<string, number>,
): number {
  const placeOf = (i: number) => seats[seatOf[i]!]!.place;
  const met = people.map((a) => people.map((b) => MATE_COST * (mates.get(pairKey(a, b)) ?? 0)));
  /** Biaya orang `i` bila berada di `place`, tanpa menghitung orang `except`. */
  const costAt = (i: number, place: number, except: number) => {
    let cost = costOf.get(people[i]!)![place]!;
    for (let k = 0; k < people.length; k++) {
      if (k !== i && k !== except && placeOf(k) === place) {
        cost += met[i]![k]!;
      }
    }
    return cost;
  };

  let improved = true;
  while (improved) {
    improved = false;
    for (let a = 0; a < people.length; a++) {
      for (let b = a + 1; b < people.length; b++) {
        const [pa, pb] = [placeOf(a), placeOf(b)];
        if (pa === pb || seats[seatOf[a]!]!.isLead !== seats[seatOf[b]!]!.isLead) continue;
        const now = costAt(a, pa, b) + costAt(b, pb, a);
        if (costAt(a, pb, b) + costAt(b, pa, a) < now) {
          [seatOf[a], seatOf[b]] = [seatOf[b]!, seatOf[a]!];
          improved = true;
        }
      }
    }
  }
  let total = 0;
  for (let i = 0; i < people.length; i++) total += costAt(i, placeOf(i), i);
  return total;
}

/** Beberapa minggu berantai: hasil minggu sebelumnya menjadi riwayat minggu berikutnya. */
export function generateWeeklyRange(
  input: Omit<GenerateWeeklyInput, 'date' | 'unavailableIds'> & {
    readonly dates: readonly NightDate[];
    readonly unavailableOn: (date: NightDate) => ReadonlySet<string>;
  },
): Result<readonly { date: NightDate; slots: readonly WeeklySlot[] }[], InsufficientStudents> {
  const history = [...input.history];
  const rounds: { date: NightDate; slots: readonly WeeklySlot[] }[] = [];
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
 * dikeluarkan, yang bisa ikut tetapi belum tercantum dimasukkan, dan tiap area tetap punya PJ.
 */
export function adjustWeekly(input: {
  readonly date: NightDate;
  readonly slots: readonly WeeklySlot[];
  /** Kebutuhan orang per area; area yang tidak tercantum dianggap butuh satu orang. */
  readonly places: readonly WeeklyPlace[];
  readonly activeStudentIds: readonly string[];
  readonly unavailableIds: ReadonlySet<string>;
  readonly history: readonly WeeklyAssignment[];
}): readonly WeeklySlot[] {
  const { date, history } = input;
  const joining = new Set(input.activeStudentIds.filter((id) => !input.unavailableIds.has(id)));
  const need = new Map(input.places.map((p) => [p.placeId, p.people]));
  const groups = [...new Set(input.slots.map((s) => s.placeId))].map((placeId) => ({
    placeId,
    people: need.get(placeId) ?? 1,
    members: input.slots
      .filter((s) => s.placeId === placeId && joining.has(s.studentId))
      .map((s) => ({ studentId: s.studentId, isLead: s.isLead })),
  }));
  const fullness = (g: (typeof groups)[number]) => g.members.length / g.people;
  const costFor = (studentId: string, placeId: string) =>
    placeCost(choreRecord(history, studentId, date), placeId);

  const listed = new Set(input.slots.map((s) => s.studentId));
  for (const id of [...joining].filter((x) => !listed.has(x))) {
    const [target] = [...groups].sort(
      (a, b) =>
        Number(a.members.length > 0) - Number(b.members.length > 0) ||
        Number(isRecentPlace(history, id, a.placeId, date)) -
          Number(isRecentPlace(history, id, b.placeId, date)) ||
        (a.members.length + 0.5) / a.people - (b.members.length + 0.5) / b.people ||
        costFor(id, a.placeId) - costFor(id, b.placeId),
    );
    target?.members.push({ studentId: id, isLead: false });
  }

  for (const empty of groups.filter((g) => g.members.length === 0)) {
    const [donor] = groups
      .filter((g) => g.members.length > 1)
      .sort((a, b) => fullness(b) - fullness(a) || b.members.length - a.members.length);
    if (!donor) continue;
    const [moved] = donor.members
      .filter((m) => !m.isLead)
      .sort((a, b) => costFor(a.studentId, empty.placeId) - costFor(b.studentId, empty.placeId));
    donor.members.splice(donor.members.indexOf(moved!), 1);
    empty.members.push(moved!);
  }

  return groups.flatMap((g) => {
    const lead =
      g.members.find((m) => m.isLead)?.studentId ??
      byLeadTurn(
        history,
        g.members.map((m) => m.studentId),
        date,
      )[0];
    return g.members.map(({ studentId }) => ({
      placeId: g.placeId,
      studentId,
      isLead: studentId === lead,
    }));
  });
}

/** Area ini baru saja dikerjakan orang itu (CR-05). */
export function isRecentPlace(
  history: readonly ChoreAssignment[],
  studentId: string,
  placeId: string,
  before: NightDate,
): boolean {
  return choreRecord(history, studentId, before).places.slice(0, PLACE_LOOKBACK).includes(placeId);
}
