import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from './api';
import * as chores from './chores';

export const keys = {
  students: ['students'] as const,
  stats: ['stats'] as const,
  unavailabilities: ['unavailabilities'] as const,
  nights: (from: string, to: string) => ['nights', from, to] as const,
  template: ['template'] as const,
  manualDuties: ['manualDuties'] as const,
  shiftTimes: ['shiftTimes'] as const,
  audit: ['audit'] as const,
  staff: ['staff'] as const,
  choreSettings: ['choreSettings'] as const,
  chorePlaces: ['chorePlaces'] as const,
  choreRounds: ['choreRounds'] as const,
  choreDuties: ['choreDuties'] as const,
  choreLimits: ['choreLimits'] as const,
  manageableSections: ['manageableSections'] as const,
};

export const useStudents = () => useQuery({ queryKey: keys.students, queryFn: api.fetchStudents });
/** `enabled` false untuk sie yang tidak boleh melihat jaga malam. */
export const useStats = (enabled = true) =>
  useQuery({ queryKey: keys.stats, queryFn: api.fetchStats, enabled });
export const useUnavailabilities = () =>
  useQuery({ queryKey: keys.unavailabilities, queryFn: api.fetchUnavailabilities });
export const useNights = (from: string, to: string, enabled = true) =>
  useQuery({ queryKey: keys.nights(from, to), queryFn: () => api.fetchNights(from, to), enabled });
export const useManualDuties = (enabled = true) =>
  useQuery({ queryKey: keys.manualDuties, queryFn: api.fetchManualDuties, enabled });
export const useTemplate = () => useQuery({ queryKey: keys.template, queryFn: api.fetchTemplate });
export const useShiftTimes = () =>
  useQuery({ queryKey: keys.shiftTimes, queryFn: api.fetchShiftTimes, staleTime: Infinity });
export const useAudit = (enabled: boolean) =>
  useQuery({ queryKey: keys.audit, queryFn: () => api.fetchAudit(), enabled });

/** Hanya admin yang boleh membaca daftar pengurus. */
export const useStaff = (enabled: boolean) =>
  useQuery({ queryKey: keys.staff, queryFn: api.fetchStaff, enabled });

export const useChoreSettings = (enabled = true) =>
  useQuery({ queryKey: keys.choreSettings, queryFn: chores.fetchChoreSettings, enabled });
export const useChorePlaces = (enabled = true) =>
  useQuery({ queryKey: keys.chorePlaces, queryFn: chores.fetchChorePlaces, enabled });
export const useChoreRounds = (enabled = true) =>
  useQuery({ queryKey: keys.choreRounds, queryFn: chores.fetchChoreRounds, enabled });
export const useChoreDuties = (enabled = true) =>
  useQuery({ queryKey: keys.choreDuties, queryFn: chores.fetchChoreDuties, enabled });
export const useChoreLimits = (enabled = true) =>
  useQuery({ queryKey: keys.choreLimits, queryFn: chores.fetchChoreLimits, enabled });

export const useManageableSections = () =>
  useQuery({ queryKey: keys.manageableSections, queryFn: api.fetchManageableSections });

/** Mutasi yang menyegarkan semua data; juga saat gagal, karena bisa jadi layarnya sudah usang. */
export function useInvalidatingMutation<TArgs, TResult = void>(
  fn: (args: TArgs) => Promise<TResult>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => client.invalidateQueries(),
    onError: () => void client.invalidateQueries(),
  });
}
