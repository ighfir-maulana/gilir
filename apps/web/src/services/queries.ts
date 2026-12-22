import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from './api';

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
};

export const useStudents = () => useQuery({ queryKey: keys.students, queryFn: api.fetchStudents });
export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: api.fetchStats });
export const useUnavailabilities = () =>
  useQuery({ queryKey: keys.unavailabilities, queryFn: api.fetchUnavailabilities });
export const useNights = (from: string, to: string) =>
  useQuery({ queryKey: keys.nights(from, to), queryFn: () => api.fetchNights(from, to) });
export const useManualDuties = () =>
  useQuery({ queryKey: keys.manualDuties, queryFn: api.fetchManualDuties });
export const useTemplate = () => useQuery({ queryKey: keys.template, queryFn: api.fetchTemplate });
export const useShiftTimes = () =>
  useQuery({ queryKey: keys.shiftTimes, queryFn: api.fetchShiftTimes, staleTime: Infinity });
export const useAudit = (enabled: boolean) =>
  useQuery({ queryKey: keys.audit, queryFn: () => api.fetchAudit(), enabled });

/** Hanya admin yang boleh membaca daftar pengurus. */
export const useStaff = (enabled: boolean) =>
  useQuery({ queryKey: keys.staff, queryFn: api.fetchStaff, enabled });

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
