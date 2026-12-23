import { useMemo } from 'react';
import { isOverdue } from '@/lib/chores';
import { nowWib, todayWib } from '@/lib/dates';
import {
  useChorePlaces,
  useChoreRounds,
  useChoreSettings,
  useStudents,
  useUnavailabilities,
} from '@/services/queries';

/** Semua yang dibutuhkan layar piket kebersihan. */
export function useChoreData() {
  const students = useStudents();
  const periods = useUnavailabilities();
  const settings = useChoreSettings();
  const places = useChorePlaces();
  const rounds = useChoreRounds();
  const queries = [students, periods, settings, places, rounds];

  const now = nowWib();

  const derived = useMemo(() => {
    const names = new Map((students.data ?? []).map((s) => [s.id, s.nickname]));
    const placeOrder = new Map((places.data ?? []).map((p, i) => [p.id, i]));
    const placeNames = new Map((places.data ?? []).map((p) => [p.id, p.name]));
    return {
      activeIds: (students.data ?? []).filter((s) => s.status === 'active').map((s) => s.id),
      nameOf: (id: string) => names.get(id) ?? 'Santri tidak dikenal',
      placeOf: (id: string) => placeNames.get(id) ?? 'Tempat tidak dikenal',
      activePlaces: (places.data ?? []).filter((p) => p.is_active),
      // Rancangan yang lewat batas waktunya tidak pernah berlaku, jadi tidak dihitung giliran.
      // Urutan tempat selalu sama dengan urutan di menu Atur.
      rounds: (rounds.data ?? [])
        .filter((r) => r.status === 'published' || !isOverdue(r, now))
        .map((r) => ({
          ...r,
          slots: [...r.slots].sort(
            (a, b) => (placeOrder.get(a.placeId) ?? 0) - (placeOrder.get(b.placeId) ?? 0),
          ),
        })),
    };
  }, [students.data, places.data, rounds.data, now]);

  return {
    today: todayWib(),
    now,
    isLoading: queries.some((q) => q.isLoading),
    error: queries.find((q) => q.error)?.error ?? null,
    periods: periods.data ?? [],
    settings: settings.data ?? null,
    ...derived,
  };
}

export type ChoreData = ReturnType<typeof useChoreData>;
