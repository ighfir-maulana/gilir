import type { Assignment, NightSlot, Shift } from '@gilir/scheduler';
import { useMemo } from 'react';
import { addDays, todayWib } from '@/lib/dates';
import type { ManualDuty, NightWithSlots } from '@/services/api';
import {
  useManualDuties,
  useNights,
  useShiftTimes,
  useStudents,
  useTemplate,
  useUnavailabilities,
} from '@/services/queries';

/** Rentang riwayat yang dimuat: cukup untuk BR-01 (jeda) dan BR-05 (2 putaran terakhir). */
export const HISTORY_DAYS = 120;
export const UPCOMING_DAYS = 30;

export function toAssignments(nights: readonly NightWithSlots[]): Assignment[] {
  return nights.flatMap((n) => n.slots.map((s) => ({ night: n.night_date, ...s })));
}

/** Catatan manual sebagai riwayat penjadwalan; posisi dalam shift tidak dikenal dan tidak dipakai. */
export function manualToAssignments(duties: readonly ManualDuty[]): Assignment[] {
  return duties.map((d) => ({
    night: d.night_date,
    shift: d.shift as Shift,
    slot: 1,
    studentId: d.student_id,
  }));
}

export function groupByShift<T>(
  slots: readonly NightSlot[],
  map: (s: NightSlot) => T,
): Record<Shift, T[]> {
  const out: Record<Shift, T[]> = { 1: [], 2: [], 3: [] };
  for (const s of [...slots].sort((a, b) => a.slot - b.slot)) out[s.shift].push(map(s));
  return out;
}

export function useScheduleData() {
  const today = todayWib();
  const from = addDays(today, -HISTORY_DAYS);
  const to = addDays(today, UPCOMING_DAYS);

  const nights = useNights(from, to);
  const students = useStudents();
  const unavailabilities = useUnavailabilities();
  const template = useTemplate();
  const manual = useManualDuties();
  const shiftTimes = useShiftTimes();

  const derived = useMemo(() => {
    const all = nights.data ?? [];
    const names = new Map((students.data ?? []).map((s) => [s.id, s.nickname]));
    return {
      published: all.filter((n) => n.status === 'published'),
      upcoming: all.filter((n) => n.night_date >= today),
      activeIds: (students.data ?? []).filter((s) => s.status === 'active').map((s) => s.id),
      nameOf: (id: string) => names.get(id) ?? 'Santri tidak dikenal',
    };
  }, [nights.data, students.data, today]);

  const manualHistory = useMemo(() => manualToAssignments(manual.data ?? []), [manual.data]);

  const isLoading = [nights, students, unavailabilities, template, manual, shiftTimes].some(
    (q) => q.isLoading,
  );
  const error =
    [nights, students, unavailabilities, template, manual, shiftTimes].find((q) => q.error)
      ?.error ?? null;

  return {
    today,
    isLoading,
    error,
    allNights: nights.data ?? [],
    periods: unavailabilities.data ?? [],
    manualHistory,
    templateBody: template.data?.body ?? '',
    shiftTimes: shiftTimes.data ?? { 1: '', 2: '', 3: '' },
    ...derived,
  };
}
