import { validateNight, type NightSlot } from '@gilir/scheduler';
import { useMemo, useState } from 'react';
import { Button, Dialog, Notice } from '@/components/ui';
import { useToast } from '@/components/Toast';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { formatShortDate, formatWaDate } from '@/lib/dates';
import { unavailableOn } from '@/lib/absences';
import { replaceInNight, type NightWithSlots } from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';
import type { NightContext } from './NightDetail';
import { toAssignments } from './useScheduleData';

interface Option {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly slots: readonly NightSlot[];
  readonly blocked: string | null;
  readonly softCount: number;
  readonly lastNight: string;
}

/** Alasan sengaja umum: jenis sakit atau urusan pribadi tidak perlu tercatat (PRV-3). */
const REASONS = ['Berhalangan', 'Tukar atas kesepakatan', 'Salah susun'] as const;
const PAST_REASONS = [
  'Yang jaga ternyata orang lain',
  'Tukar atas kesepakatan',
  'Salah catat',
] as const;
const SUGGESTED = 5;

/**
 * FR-4.1, FR-4.2, FR-4.6: ganti santri dengan yang lain, atau tukar shift di malam yang sama.
 * Usulan teratas: paling sesuai aturan, lalu paling lama tidak jaga.
 */
export function ReplaceDialog({
  night,
  studentId,
  ctx,
  onDone,
  onClose,
}: {
  night: NightWithSlots;
  studentId: string;
  ctx: Omit<NightContext, 'share'>;
  onDone?: () => void;
  onClose: () => void;
}) {
  const { isAdmin } = useSignedIn();
  const toast = useToast();
  const [mode, setMode] = useState<'replace' | 'swap'>('replace');
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const isPast = night.night_date < ctx.today;
  const reasons = isPast ? PAST_REASONS : REASONS;
  const [reason, setReason] = useState<string>(reasons[0]);
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(replaceInNight);

  const name = ctx.nameOf(studentId);
  const current = night.slots.find((s) => s.studentId === studentId);

  const { replacements, swaps } = useMemo(() => {
    const others = ctx.allNights.filter((n) => n.night_date !== night.night_date);
    const otherNights = [...ctx.manualHistory, ...toAssignments(others)];
    const unavailable = unavailableOn(ctx.periods, night.night_date);
    const check = (slots: readonly NightSlot[], incoming: string | null) => {
      const report = validateNight({
        night: night.night_date,
        slots,
        activeStudentIds: ctx.activeIds,
        unavailableIds: unavailable,
        otherNights,
      });
      // Hanya santri yang baru masuk yang bisa memblokir; masalah lain diganti sendiri-sendiri.
      const hard = report.hard.find((h) => incoming !== null && h.studentIds.includes(incoming));
      const blocked = !hard
        ? null
        : hard.code === 'CONSECUTIVE_NIGHT'
          ? 'Jaga di malam sebelum atau sesudahnya'
          : hard.code === 'UNAVAILABLE'
            ? 'Sedang izin, cuti, atau sakit'
            : hard.message;
      return { blocked, softCount: report.soft.length };
    };
    const lastNightOf = (id: string) =>
      otherNights
        .filter((a) => a.studentId === id && a.night < night.night_date)
        .map((a) => a.night)
        .sort()
        .at(-1) ?? '';

    const scheduled = new Set(night.slots.map((s) => s.studentId));
    const replacements: Option[] = ctx.activeIds
      .filter((id) => !scheduled.has(id))
      .map((id) => {
        const slots = night.slots.map((s) =>
          s.studentId === studentId ? { ...s, studentId: id } : s,
        );
        const lastNight = lastNightOf(id);
        return {
          id,
          name: ctx.nameOf(id),
          detail: lastNight
            ? `Terakhir jaga ${formatShortDate(lastNight)}`
            : 'Belum pernah jaga akhir-akhir ini',
          slots,
          lastNight,
          ...check(slots, id),
        };
      })
      .sort(
        (a, b) =>
          Number(a.blocked !== null) - Number(b.blocked !== null) ||
          a.softCount - b.softCount ||
          a.lastNight.localeCompare(b.lastNight) ||
          a.name.localeCompare(b.name, 'id'),
      );

    const swaps: Option[] = night.slots
      .filter((s) => s.studentId !== studentId && s.shift !== current?.shift)
      .map((other) => {
        const slots = night.slots.map((s) =>
          s.studentId === studentId
            ? { ...s, studentId: other.studentId }
            : s.studentId === other.studentId
              ? { ...s, studentId }
              : s,
        );
        return {
          id: other.studentId,
          name: ctx.nameOf(other.studentId),
          detail: `${name} pindah ke Shift ${other.shift}`,
          slots,
          lastNight: '',
          ...check(slots, null),
        };
      });
    return { replacements, swaps };
  }, [night, studentId, current?.shift, ctx, name]);

  if (isPast && !isAdmin) {
    return (
      <Dialog open onClose={onClose} title={`Ganti ${name}`}>
        <Notice tone="warn">
          Tanggalnya sudah berganti, jadi jadwal malam ini hanya bisa diubah oleh admin.
        </Notice>
      </Dialog>
    );
  }

  // Data terbaru datang selagi dialog terbuka dan santri ini ternyata sudah diganti.
  if (!current && !save.isPending) {
    return (
      <Dialog open onClose={onClose} title={`Ganti ${name}`}>
        <Notice tone="warn">
          {name} sudah tidak terjadwal pada {formatWaDate(night.night_date)}. Kemungkinan baru saja
          diganti pengurus lain.
        </Notice>
        <Button onClick={onClose} className="mt-4 w-full">
          Lihat jadwal terbaru
        </Button>
      </Dialog>
    );
  }

  const q = query.trim().toLowerCase();
  const pool = mode === 'replace' ? replacements : swaps;
  const available = pool.filter((o) => !o.blocked && o.name.toLowerCase().includes(q));
  const blocked = pool.filter((o) => o.blocked && o.name.toLowerCase().includes(q));
  const limited = mode === 'replace' && !showAll && q === '';
  const visible = limited ? available.slice(0, SUGGESTED) : available;
  const pick = pool.find((o) => o.id === chosen) ?? null;

  async function onConfirm() {
    if (!pick) return;
    setError(null);
    try {
      await save.mutateAsync({ night, slots: pick.slots, reason, isPast });
      toast(
        mode === 'replace' ? `${name} diganti ${pick.name}.` : `${name} dan ${pick.name} bertukar.`,
      );
      onDone?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function changeMode(next: 'replace' | 'swap') {
    setMode(next);
    setChosen(null);
    setQuery('');
    setReason(next === 'replace' ? reasons[0] : reasons[1]);
  }

  return (
    <Dialog open onClose={onClose} title={`Ganti ${name}`}>
      <p className="-mt-3 text-ink-soft">
        {formatWaDate(night.night_date)}
        {current && `, Shift ${current.shift}`}
      </p>

      <div role="group" aria-label="Cara mengganti" className="mt-4 grid grid-cols-2 gap-2">
        {(
          [
            ['replace', 'Santri lain'],
            ['swap', 'Tukar shift'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => changeMode(value)}
            className={`min-h-11 rounded-lg border px-2 font-semibold ${mode === value ? 'border-ink bg-ink text-white' : 'border-control bg-paper'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'replace' && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari nama"
          aria-label="Cari nama santri"
          className="mt-4 block min-h-11 w-full rounded-lg border border-control px-3 text-base"
        />
      )}

      <fieldset className="mt-4">
        <legend className="font-bold">
          {mode === 'swap'
            ? 'Bertukar dengan siapa?'
            : limited
              ? 'Disarankan, paling lama tidak jaga'
              : 'Pilih pengganti'}
        </legend>
        <div className="mt-2 max-h-[32dvh] overflow-y-auto">
          {visible.map((o) => (
            <label
              key={o.id}
              className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line px-2 py-1.5 hover:bg-kain has-checked:bg-daun/10"
            >
              <input
                type="radio"
                name="pengganti"
                checked={chosen === o.id}
                onChange={() => setChosen(o.id)}
                className="size-5 accent-daun"
              />
              <span>
                <span className="block font-bold">{o.name}</span>
                <span className="block text-sm text-ink-soft">{o.detail}</span>
              </span>
            </label>
          ))}
          {visible.length === 0 && (
            <p className="py-3 text-ink-soft">
              {q
                ? 'Tidak ada santri yang cocok dan bisa jaga.'
                : 'Tidak ada santri yang bisa jaga.'}
            </p>
          )}
          {q !== '' &&
            blocked.map((o) => (
              <p key={o.id} className="border-b border-line px-2 py-2 pl-10">
                <span className="block font-bold text-ink-soft">{o.name}</span>
                <span className="block text-sm text-danger">Tidak bisa. {o.blocked}.</span>
              </p>
            ))}
        </div>
        {limited && available.length > SUGGESTED && (
          <Button variant="quiet" onClick={() => setShowAll(true)} className="mt-1 -ml-2">
            Lihat semua ({available.length} santri)
          </Button>
        )}
      </fieldset>

      {night.status === 'published' && (
        <label className="mt-4 block">
          <span className="text-sm font-semibold">Alasan</span>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 block min-h-11 w-full rounded-lg border border-control bg-paper px-3 text-base"
          >
            {reasons.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <Button
        className="mt-5 min-h-12 w-full text-base"
        disabled={!pick || save.isPending}
        onClick={() => void onConfirm()}
      >
        {save.isPending
          ? 'Menyimpan…'
          : !pick
            ? 'Pilih satu nama dulu'
            : mode === 'replace'
              ? `Ganti ${name} dengan ${pick.name}`
              : `Tukar ${name} dengan ${pick.name}`}
      </Button>
    </Dialog>
  );
}
