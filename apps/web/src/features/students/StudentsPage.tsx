import { ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { addDays, formatShortDate, todayWib } from '@/lib/dates';
import { unavailableOn, type Student } from '@/services/api';
import {
  useManualDuties,
  useNights,
  useStats,
  useStudents,
  useUnavailabilities,
} from '@/services/queries';
import { HISTORY_DAYS, UPCOMING_DAYS } from '@/features/schedule/useScheduleData';
import { BulkAddDialog } from './BulkAddDialog';
import { pastDuties } from './pastDuties';
import { StudentDialog } from './StudentDialog';

type Filter = 'active' | 'away' | 'alumni';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'away', label: 'Tidak bisa jaga' },
  { value: 'alumni', label: 'Sudah keluar' },
];

export function StudentsPage() {
  const students = useStudents();
  const stats = useStats();
  const periods = useUnavailabilities();
  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Student | null>(null);
  const [params, setParams] = useSearchParams();
  const adding = params.has('tambah');
  const today = todayWib();
  // Rentang yang sama dengan Beranda, sehingga datanya dipakai bersama.
  const nights = useNights(addDays(today, -HISTORY_DAYS), addDays(today, UPCOMING_DAYS));
  const manual = useManualDuties();

  const rows = useMemo(() => {
    const away = unavailableOn(periods.data ?? [], today);
    const statOf = new Map((stats.data ?? []).map((s) => [s.student_id, s]));
    const KIND = { izin: 'Izin', cuti: 'Cuti', sakit: 'Sakit' } as const;
    const awayText = (id: string) => {
      const p = (periods.data ?? []).find(
        (x) =>
          x.student_id === id && x.starts_on <= today && (x.ends_on === null || x.ends_on >= today),
      );
      if (!p) return null;
      return p.ends_on
        ? `${KIND[p.kind]} sampai ${formatShortDate(p.ends_on)}`
        : `${KIND[p.kind]}, belum kembali`;
    };
    return (students.data ?? []).map((s) => {
      const st = statOf.get(s.id);
      return {
        student: s,
        group: (s.status === 'alumni' ? 'alumni' : away.has(s.id) ? 'away' : 'active') as Filter,
        total: st?.total_duties ?? 0,
        lastDate: st?.last_duty_date ?? null,
        lastShift: st?.last_shift ?? null,
        away: s.status === 'active' ? awayText(s.id) : null,
      };
    });
  }, [students.data, stats.data, periods.data, today]);

  if (students.isLoading || stats.isLoading || periods.isLoading) return <Loading />;
  const error = students.error ?? stats.error ?? periods.error;
  if (error) return <Notice tone="danger">{error.message}</Notice>;

  const counts = Object.fromEntries(
    FILTERS.map((f) => [f.value, rows.filter((r) => r.group === f.value).length]),
  );
  const visible = rows.filter(
    (r) =>
      r.group === filter && r.student.nickname.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <>
      <PageTitle
        action={
          <Button onClick={() => setParams({ tambah: '1' })}>
            <Plus className="size-4" aria-hidden /> Tambah santri
          </Button>
        }
      >
        Santri
      </PageTitle>

      <div
        role="group"
        aria-label="Kelompok santri"
        className="flex gap-x-5 overflow-x-auto overflow-y-hidden border-b border-line text-[0.9375rem] font-semibold whitespace-nowrap"
      >
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`-mb-px min-h-11 border-b-2 ${filter === f.value ? 'border-ink text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {f.label} <span className="font-normal tabular-nums">{counts[f.value]}</span>
          </button>
        ))}
      </div>

      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Cari nama"
        aria-label="Cari nama santri"
        className="mt-4 block min-h-11 w-full rounded-lg border border-control bg-paper px-3 text-base"
      />

      {visible.length === 0 ? (
        <p className="py-10 text-center text-ink-soft">
          {query
            ? `Tidak ada santri bernama "${query.trim()}".`
            : filter === 'away'
              ? 'Semua santri bisa jaga malam ini.'
              : filter === 'alumni'
                ? 'Belum ada santri yang keluar.'
                : 'Belum ada santri. Tekan "Tambah santri" untuk memasukkan daftar nama.'}
        </p>
      ) : (
        <ul className="mt-2 lg:columns-2 lg:gap-x-10">
          {visible.map((r) => (
            <li key={r.student.id} className="break-inside-avoid border-b border-line">
              <button
                type="button"
                onClick={() => setEditing(r.student)}
                className="flex w-full items-center gap-4 py-3 text-left hover:bg-paper/70"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{r.student.nickname}</span>
                  <span className="block text-sm text-ink-soft">
                    {r.away
                      ? r.away
                      : r.lastDate
                        ? r.lastDate >= today
                          ? `Akan jaga ${formatShortDate(r.lastDate)} di Shift ${r.lastShift}, giliran ke-${r.total}`
                          : `Sudah jaga ${r.total} kali, terakhir ${formatShortDate(r.lastDate)} di Shift ${r.lastShift}`
                        : 'Belum pernah jaga'}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-soft" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      {adding && (
        <BulkAddDialog
          existing={(students.data ?? [])
            .filter((s) => s.status === 'active')
            .map((s) => s.nickname)}
          onClose={() => setParams({}, { replace: true })}
        />
      )}
      {editing && (
        <StudentDialog
          student={editing}
          periods={(periods.data ?? []).filter((p) => p.student_id === editing.id)}
          scheduledNights={(nights.data ?? [])
            .filter((n) => n.night_date >= today && n.slots.some((s) => s.studentId === editing.id))
            .map((n) => n.night_date)}
          duties={pastDuties(editing.id, today, nights.data ?? [], manual.data ?? [])}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
