import { useMemo } from 'react';
import {
  busyBetween,
  forbiddenPlaces,
  isOverdue,
  participants,
  recordedHistory,
  toChoreHistory,
} from '@/lib/chores';
import { nowWib, todayWib } from '@/lib/dates';
import type { ChoreKind } from '@/services/chores';
import {
  useChoreDuties,
  useChoreLimits,
  useChorePlaces,
  useChoreRounds,
  useChoreSettings,
  useStudents,
  useUnavailabilities,
} from '@/services/queries';

/** Semua yang dibutuhkan layar satu jenis piket kebersihan. */
export function useChoreData(kind: ChoreKind) {
  const students = useStudents();
  const periods = useUnavailabilities();
  const settings = useChoreSettings();
  const places = useChorePlaces();
  const rounds = useChoreRounds();
  const duties = useChoreDuties();
  const limits = useChoreLimits();
  const queries = [students, periods, settings, places, rounds, duties, limits];

  const now = nowWib();

  const derived = useMemo(() => {
    const names = new Map((students.data ?? []).map((s) => [s.id, s.nickname]));
    const ownPlaces = (places.data ?? []).filter((p) => p.kind === kind);
    const placeOrder = new Map((places.data ?? []).map((p, i) => [p.id, i]));
    const placeNames = new Map((places.data ?? []).map((p) => [p.id, p.name]));
    // Rancangan yang lewat batas waktunya tidak pernah berlaku, jadi tidak dihitung giliran.
    // Urutan tempat selalu sama dengan urutan di menu Atur.
    const allRounds = (rounds.data ?? [])
      .filter((r) => r.status === 'published' || !isOverdue(r, now))
      .map((r) => ({
        ...r,
        slots: [...r.slots].sort(
          (a, b) =>
            (placeOrder.get(a.placeId) ?? 0) - (placeOrder.get(b.placeId) ?? 0) ||
            (names.get(a.studentId) ?? '').localeCompare(names.get(b.studentId) ?? '', 'id'),
        ),
      }));
    const recorded = (k: ChoreKind) =>
      recordedHistory((duties.data ?? []).filter((d) => d.kind === k));
    const scrapAreaIds = new Set((places.data ?? []).filter((p) => p.is_scrap).map((p) => p.id));
    const activeIds = (students.data ?? []).filter((s) => s.status === 'active').map((s) => s.id);
    return {
      /** Semua santri aktif, untuk mencocokkan nama. */
      activeIds,
      /** Yang ikut dibagi di jenis piket ini. */
      joiningIds: participants(activeIds, limits.data ?? [], kind),
      forbidden: forbiddenPlaces(limits.data ?? []),
      nameOf: (id: string) => names.get(id) ?? 'Santri tidak dikenal',
      /** Kosong untuk rosok, yang tidak memakai tempat. */
      placeOf: (id: string) => (id ? (placeNames.get(id) ?? 'Tempat tidak dikenal') : ''),
      activePlaces: ownPlaces.filter((p) => p.is_active),
      places: ownPlaces,
      rounds: allRounds.filter((r) => r.kind === kind),
      scrapAreaIds,
      /**
       * Giliran di luar jadwal jenis ini: catatan per orang, dan rosok sebagai area mingguan yang
       * mengisi antrean rosok yang sama (CR-12).
       */
      extraHistory: [
        ...recorded(kind),
        ...(kind === 'scrap'
          ? [
              ...toChoreHistory(allRounds.filter((r) => r.kind === 'weekly')),
              ...recorded('weekly'),
            ].filter((h) => scrapAreaIds.has(h.placeId))
          : []),
      ],
      scrapHistory: [
        ...toChoreHistory(allRounds.filter((r) => r.kind === 'scrap')),
        ...recorded('scrap'),
      ],
      busyBetween: (from: string, to: string) =>
        busyBetween(allRounds, duties.data ?? [], kind, from, to),
    };
  }, [students.data, places.data, rounds.data, duties.data, limits.data, now, kind]);

  return {
    kind,
    today: todayWib(),
    now,
    isLoading: queries.some((q) => q.isLoading),
    error: queries.find((q) => q.error)?.error ?? null,
    periods: periods.data ?? [],
    settings: settings.data?.find((s) => s.kind === kind) ?? null,
    ...derived,
  };
}

export type ChoreData = ReturnType<typeof useChoreData>;
