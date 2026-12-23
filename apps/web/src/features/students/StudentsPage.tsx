import { ChevronRight, Plus } from 'lucide-react';
import type { ChoreKind } from '@/services/chores';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { choreRecord, SHIFTS } from '@gilir/scheduler';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { Button, Loading, Notice, PageTitle, SelectField } from '@/components/ui';
import { recordedHistory, toChoreHistory } from '@/lib/chores';
import { describeLimits } from './ChoreLimitsDialog';
import { addDays, formatShortDate, nowWib, todayWib } from '@/lib/dates';
import { unavailableOn } from '@/lib/absences';
import type { Student } from '@/services/api';
import {
  useChoreDuties,
  useChoreLimits,
  useChorePlaces,
  useChoreRounds,
  useChoreSettings,
  useManualDuties,
  useNights,
  useStats,
  useStudents,
  useUnavailabilities,
} from '@/services/queries';
import { HISTORY_DAYS, UPCOMING_DAYS } from '@/features/schedule/useScheduleData';
import { BulkAddDialog } from './BulkAddDialog';
import { matchesDuty, NO_FILTER, turnOf, type DutyFilter } from './dutyFilter';
import { pastChores } from './pastChores';
import { pastDuties } from './pastDuties';
import { StudentDialog } from './StudentDialog';

type Filter = 'active' | 'away' | 'alumni';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'away', label: 'Tidak bisa jaga' },
  { value: 'alumni', label: 'Sudah keluar' },
];

const TURNS: { value: DutyFilter['turn']; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'upcoming', label: 'Akan jaga' },
  { value: 'done', label: 'Sudah jaga' },
  { value: 'never', label: 'Belum pernah jaga' },
];

/** Keterangan jaga malam dan tombol ubah santri hanya untuk sie ketertiban (ADR 0005). */
export function StudentsPage() {
  const { isSecurity } = useSignedIn();
  const students = useStudents();
  const stats = useStats(isSecurity);
  const periods = useUnavailabilities();
  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [duty, setDuty] = useState<DutyFilter>(NO_FILTER);
  const [editing, setEditing] = useState<Student | null>(null);
  const [params, setParams] = useSearchParams();
  const adding = isSecurity && params.has('tambah');
  const today = todayWib();
  // Rentang yang sama dengan Beranda, sehingga datanya dipakai bersama.
  const nights = useNights(
    addDays(today, -HISTORY_DAYS),
    addDays(today, UPCOMING_DAYS),
    isSecurity,
  );
  const manual = useManualDuties(isSecurity);
  const places = useChorePlaces(!isSecurity);
  const rounds = useChoreRounds(!isSecurity);
  const choreDuties = useChoreDuties(!isSecurity);
  const choreLimits = useChoreLimits(!isSecurity);
  const choreSettings = useChoreSettings(!isSecurity);
  const limitsOf = (id: string) => choreLimits.data?.find((l) => l.student_id === id) ?? null;
  const chores = useMemo(() => {
    const placeOf = new Map((places.data ?? []).map((p) => [p.id, p.name]));
    const published = (rounds.data ?? []).filter((r) => r.status === 'published');
    const historyOf = (kind: ChoreKind) => [
      ...toChoreHistory(published.filter((x) => x.kind === kind)),
      ...recordedHistory((choreDuties.data ?? []).filter((x) => x.kind === kind)),
    ];
    return {
      placeOf,
      published,
      bathroom: historyOf('bathroom'),
      weekly: historyOf('weekly'),
      tank: historyOf('tank'),
      scrap: historyOf('scrap'),
      scrapAreas: new Set((places.data ?? []).filter((p) => p.is_scrap).map((p) => p.id)),
    };
  }, [places.data, rounds.data, choreDuties.data]);
  /** Keterangan di bawah nama untuk sie kebersihan. */
  const choreText = (id: string) => {
    const kuras = choreRecord(chores.bathroom, id, '9999-12-31');
    // Tempat bisa kosong di catatan yang tempatnya tidak diingat.
    const at = (date: string, placeId: string | undefined) => {
      const place = chores.placeOf.get(placeId ?? '');
      return `${formatShortDate(date)}${place ? ` di ${place}` : ''}`;
    };
    const when = (record: typeof kuras) => at(record.lastDate!, record.places[0]);
    const limits = limitsOf(id);
    const parts = [
      !kuras.lastDate
        ? limits?.skip_kinds.includes('bathroom')
          ? ''
          : 'Belum pernah menguras.'
        : kuras.lastDate >= today
          ? `Akan menguras ${when(kuras)}, giliran ke-${kuras.total}.`
          : `Sudah menguras ${kuras.total} kali, terakhir ${when(kuras)}.`,
    ];
    const weekly = chores.weekly
      .filter((h) => h.studentId === id)
      .sort((a, b) => a.date.localeCompare(b.date));
    const next = weekly.find((h) => h.date >= today) ?? weekly.at(-1);
    if (next) parts.push(`Bersih-bersih ${at(next.date, next.placeId)}.`);
    const tank = choreRecord(chores.tank, id, '9999-12-31').total;
    const scrap =
      choreRecord(chores.scrap, id, '9999-12-31').total +
      chores.weekly.filter((h) => h.studentId === id && chores.scrapAreas.has(h.placeId)).length;
    if (tank > 0) parts.push(`Tandon ${tank} kali.`);
    if (scrap > 0) parts.push(`Rosok ${scrap} kali.`);
    const limited = describeLimits(
      limits,
      places.data ?? [],
      choreSettings.data?.find((x) => x.kind === 'weekly')?.start_weekday,
    );
    if (limited) parts.push(limited);
    return parts.filter(Boolean).join(' ');
  };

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

  const queries = [
    students,
    stats,
    periods,
    places,
    rounds,
    choreDuties,
    choreLimits,
    choreSettings,
  ];
  if (queries.some((q) => q.isLoading)) return <Loading />;
  const error = queries.find((q) => q.error)?.error;
  if (error) return <Notice tone="danger">{error.message}</Notice>;

  const counts = Object.fromEntries(
    FILTERS.map((f) => [f.value, rows.filter((r) => r.group === f.value).length]),
  );
  const name = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      r.group === filter &&
      r.student.nickname.toLowerCase().includes(name) &&
      matchesDuty(r, duty, today),
  );
  const dutyFiltered = duty.turn !== 'all' || duty.shift !== 'all';
  const narrowed = dutyFiltered || name !== '';
  const clearFilters = () => {
    setQuery('');
    setDuty(NO_FILTER);
  };

  return (
    <>
      <PageTitle
        action={
          isSecurity && (
            <Button onClick={() => setParams({ tambah: '1' })}>
              <Plus className="size-4" aria-hidden /> Tambah santri
            </Button>
          )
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
            className={`-mb-px min-h-11 border-b-2 ${filter === f.value ? 'border-daun text-daun' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {f.value === 'away' && !isSecurity ? 'Berhalangan' : f.label}{' '}
            <span className="font-normal tabular-nums">{counts[f.value]}</span>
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

      {isSecurity && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <SelectField
            label="Giliran"
            value={duty.turn}
            onChange={(e) => setDuty({ ...duty, turn: e.target.value as DutyFilter['turn'] })}
          >
            {TURNS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Shift"
            value={duty.shift}
            onChange={(e) =>
              setDuty({ ...duty, shift: SHIFTS.find((s) => String(s) === e.target.value) ?? 'all' })
            }
          >
            <option value="all">Semua</option>
            {SHIFTS.map((s) => (
              <option key={s} value={s}>
                Shift {s}
              </option>
            ))}
          </SelectField>
        </div>
      )}

      {/* Wadahnya selalu ada supaya pembaca layar mengumumkan perubahan jumlah. */}
      <div className={`flex items-center justify-between gap-3 ${narrowed ? 'mt-2' : ''}`}>
        <p role="status" className="text-sm text-ink-soft">
          {narrowed && `Menampilkan ${visible.length} dari ${counts[filter]} santri`}
        </p>
        {narrowed && (
          <Button variant="quiet" onClick={clearFilters} className="-mr-4 shrink-0">
            Hapus filter
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-ink-soft">
          {dutyFiltered
            ? 'Tidak ada santri yang cocok dengan filter ini.'
            : name
              ? `Tidak ada santri bernama "${query.trim()}".`
              : filter === 'away'
                ? 'Tidak ada yang berhalangan hari ini.'
                : filter === 'alumni'
                  ? 'Belum ada santri yang keluar.'
                  : !isSecurity
                    ? 'Belum ada santri. Daftarnya diisi sie ketertiban dan keamanan.'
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
                    {r.away || !isSecurity
                      ? (r.away ?? choreText(r.student.id))
                      : r.lastDate
                        ? turnOf(r, today) === 'upcoming'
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
          scheduledDates={
            isSecurity
              ? (nights.data ?? [])
                  .filter(
                    (n) => n.night_date >= today && n.slots.some((s) => s.studentId === editing.id),
                  )
                  .map((n) => [n.night_date, n.night_date] as const)
              : chores.published
                  .filter(
                    (r) => r.due_on >= today && r.slots.some((s) => s.studentId === editing.id),
                  )
                  .map((r) => [r.starts_on, r.due_on] as const)
          }
          chores={pastChores(editing.id, nowWib(), rounds.data ?? [], choreDuties.data ?? [])}
          places={places.data ?? []}
          limits={limitsOf(editing.id)}
          duties={pastDuties(editing.id, today, nights.data ?? [], manual.data ?? [])}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
