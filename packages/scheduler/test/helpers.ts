import {
  addDays,
  createSeededRandom,
  generateNight,
  type Assignment,
  type NightDraft,
} from '../src';

export const ids = (n: number) =>
  Array.from({ length: n }, (_, i) => `s${String(i).padStart(3, '0')}`);

export interface SimulationOptions {
  students: number;
  nights: number;
  absentRate: number;
  randomMode: boolean;
  seed: number;
}

export interface SimulationResult {
  history: Assignment[];
  drafts: NightDraft[];
  absences: Map<string, Set<string>>;
}

/** Menjalankan generator malam demi malam, mensimulasikan izin acak. */
export function simulate(opts: SimulationOptions): SimulationResult {
  const roster = ids(opts.students);
  const absenceRandom = createSeededRandom(opts.seed ^ 0x5bd1e995);
  const schedulerRandom = createSeededRandom(opts.seed);
  const history: Assignment[] = [];
  const drafts: NightDraft[] = [];
  const absences = new Map<string, Set<string>>();
  for (let i = 0; i < opts.nights; i++) {
    const night = addDays('2027-01-01', i);
    const absent = new Set(roster.filter(() => absenceRandom() < opts.absentRate));
    absences.set(night, absent);
    const result = generateNight({
      night,
      activeStudentIds: roster,
      unavailableIds: absent,
      history,
      randomMode: opts.randomMode,
      random: schedulerRandom,
    });
    if (!result.ok) throw new Error(result.error.message);
    drafts.push(result.value);
    history.push(...result.value.slots.map((s) => ({ ...s, night })));
  }
  return { history, drafts, absences };
}

export function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}
