import type { Shift, SoftWarning } from '@gilir/scheduler';
import type { NightMoment } from '@/lib/nightClock';

export interface BandPerson {
  readonly studentId: string;
  readonly name: string;
}

const SHIFT_TONE: Record<Shift, string> = {
  1: 'band-1 text-white',
  2: 'band-2 text-white',
  3: 'band-3 text-ink',
};

const WARNING_TEXT: Record<SoftWarning['code'], string> = {
  ROTATION_BROKEN: 'giliran shift-nya melompat',
  SAME_SHIFT_REPEAT: 'shift sama dengan jaga terakhir',
  PAIR_REPEAT: 'baru saja berpasangan',
};

/**
 * Pita malam: tiga shift sebagai satu rentang dari senja ke fajar.
 * `now` menandai posisi jam saat ini di dalam shift yang sedang berjalan.
 */
export function NightBand({
  shifts,
  times,
  warnings = [],
  onSwap,
  now,
  size = 'regular',
}: {
  shifts: Record<Shift, readonly BandPerson[]>;
  times: Record<Shift, string>;
  warnings?: readonly SoftWarning[];
  onSwap?: (studentId: string) => void;
  now?: NightMoment | null;
  size?: 'regular' | 'large';
}) {
  const warned = new Map<string, string[]>();
  for (const w of warnings) {
    for (const id of w.studentIds) {
      warned.set(id, [...new Set([...(warned.get(id) ?? []), WARNING_TEXT[w.code]])]);
    }
  }
  const nameSize = size === 'large' ? 'text-2xl sm:text-[1.6rem]' : 'text-lg';

  return (
    <ol className="night-band grid grid-cols-1 overflow-hidden rounded-2xl sm:grid-cols-3">
      {([1, 2, 3] as const).map((shift) => {
        const active = now?.shift === shift;
        return (
          <li
            key={shift}
            aria-current={active ? 'time' : undefined}
            className={`relative px-4 ${size === 'large' ? 'py-5' : 'py-3'} ${SHIFT_TONE[shift]}`}
          >
            {active && (
              <NowMarker progress={now.progress} className={shift === 3 ? 'bg-ink' : 'bg-kunyit'} />
            )}
            <p className="flex items-baseline gap-2 text-sm">
              <span className="font-bold">Shift {shift}</span>
              <span className="tabular-nums opacity-95">{times[shift]}</span>
              {active && (
                <span
                  className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-bold ${shift === 3 ? 'bg-ink text-white' : 'bg-kunyit text-ink'}`}
                >
                  Sedang jaga
                </span>
              )}
            </p>
            <ul className="mt-1.5 space-y-1">
              {shifts[shift].map((p) => (
                <li key={p.studentId} className="flex min-h-9 items-center justify-between gap-2">
                  <span className={`${nameSize} leading-tight font-extrabold tracking-tight`}>
                    {p.name}
                    {warned.has(p.studentId) && (
                      <span className="mt-0.5 block text-xs font-medium tracking-normal opacity-90">
                        {warned.get(p.studentId)!.join(', ')}
                      </span>
                    )}
                  </span>
                  {onSwap && (
                    <button
                      type="button"
                      onClick={() => onSwap(p.studentId)}
                      aria-label={`Ganti ${p.name}`}
                      className="min-h-11 shrink-0 rounded-lg border border-current/50 px-3 text-sm font-bold hover:bg-current/15"
                    >
                      Ganti
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

/** Seberapa jauh shift sudah berjalan: bilah di tepi bawah agar tidak pernah menimpa nama. */
function NowMarker({ progress, className }: { progress: number; className: string }) {
  return (
    <span
      aria-hidden
      className={`absolute bottom-0 left-0 h-1.5 ${className}`}
      style={{ width: `${Math.round(progress * 100)}%` }}
    />
  );
}

/** Ringkasan satu baris untuk daftar malam: titik warna shift + pasangan nama. */
export function PairsLine({ shifts }: { shifts: Record<Shift, readonly string[]> }) {
  const dot: Record<Shift, string> = {
    1: 'bg-senja',
    2: 'bg-botol',
    3: 'bg-kunyit ring-1 ring-ink/50',
  };
  return (
    <dl className="grid gap-x-5 gap-y-1 sm:grid-cols-3">
      {([1, 2, 3] as const).map((shift) => (
        <div key={shift} className="flex min-w-0 items-center gap-2">
          <dt className="flex shrink-0 items-center gap-1.5 text-sm text-ink-soft tabular-nums">
            <span aria-hidden className={`size-2.5 rounded-full ${dot[shift]}`} />
            <span className="sr-only">Shift</span>
            {shift}
          </dt>
          <dd className="min-w-0 font-semibold wrap-anywhere">{shifts[shift].join(' & ')}</dd>
        </div>
      ))}
    </dl>
  );
}
