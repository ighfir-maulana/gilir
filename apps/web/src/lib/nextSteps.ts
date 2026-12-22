import { addDays } from './dates';

/** Batas aman: 6 orang per malam dan tidak boleh dua malam beruntun (BR-02). */
export const MIN_STUDENTS = 12;

export interface PlannedNight {
  readonly night_date: string;
  readonly status: 'draft' | 'published';
  readonly slots: readonly { studentId: string }[];
}

export type NextStep =
  | { kind: 'add-students'; have: number }
  | { kind: 'write-message' }
  /** Baru satu admin yang bisa masuk; `waitingFor` = admin yang belum membuka tautannya. */
  | { kind: 'add-admin'; waitingFor: string | null }
  | { kind: 'replace'; night: string; studentId: string }
  | { kind: 'approve'; nights: readonly string[] }
  | { kind: 'create'; lastPlanned: string | null };

/**
 * Apa yang perlu dikerjakan admin sekarang, urut dari yang paling mendesak.
 * Beranda menampilkan daftar ini agar admin tidak perlu mengingat alur kerjanya.
 */
export function nextSteps(input: {
  today: string;
  tonight: string;
  nights: readonly PlannedNight[];
  activeIds: readonly string[];
  unavailableOn: (night: string) => ReadonlySet<string>;
  hasMessage: boolean;
  /** Admin aktif; null bila tidak diketahui (operator tidak boleh melihatnya). */
  admins: readonly { name: string; hasSignedIn: boolean }[] | null;
}): NextStep[] {
  const steps: NextStep[] = [];
  const active = new Set(input.activeIds);
  const upcoming = input.nights.filter((n) => n.night_date >= input.today);

  if (active.size < MIN_STUDENTS) steps.push({ kind: 'add-students', have: active.size });

  for (const n of upcoming) {
    const away = input.unavailableOn(n.night_date);
    for (const s of n.slots) {
      if (away.has(s.studentId) || !active.has(s.studentId)) {
        steps.push({ kind: 'replace', night: n.night_date, studentId: s.studentId });
      }
    }
  }

  const drafts = upcoming.filter((n) => n.status === 'draft').map((n) => n.night_date);
  if (drafts.length > 0) steps.push({ kind: 'approve', nights: drafts });

  const lastPlanned = input.nights
    .filter((n) => n.night_date >= input.tonight)
    .map((n) => n.night_date)
    .sort()
    .at(-1);
  const runningOut = lastPlanned === undefined || lastPlanned <= addDays(input.today, 1);
  if (active.size >= MIN_STUDENTS && drafts.length === 0 && runningOut) {
    steps.push({ kind: 'create', lastPlanned: lastPlanned ?? null });
  }

  if (!input.hasMessage) steps.push({ kind: 'write-message' });
  if (input.admins && input.admins.filter((a) => a.hasSignedIn).length < 2) {
    const waitingFor = input.admins.find((a) => !a.hasSignedIn)?.name ?? null;
    steps.push({ kind: 'add-admin', waitingFor });
  }
  return steps;
}
