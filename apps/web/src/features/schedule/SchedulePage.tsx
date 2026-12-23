import { ChevronDown, Plus, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PairsLine } from '@/components/NightBand';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Loading, Notice, useDocumentTitle } from '@/components/ui';
import { formatWaDate, nightLabel } from '@/lib/dates';
import { MIN_STUDENTS, nextSteps } from '@/lib/nextSteps';
import { currentMoment, type NightMoment } from '@/lib/nightClock';
import { unavailableOn } from '@/lib/absences';
import { publishNights, type NightWithSlots } from '@/services/api';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { useInvalidatingMutation, useStaff } from '@/services/queries';
import { GenerateForm } from './GenerateForm';
import { NextStepsPanel } from './NextStepsPanel';
import { NightDetail, type NightContext } from './NightDetail';
import { ReplaceDialog } from './ReplaceDialog';
import { ShareDialog } from './ShareDialog';
import { groupByShift, useScheduleData } from './useScheduleData';

/** Memperbarui penanda "sekarang" tiap menit. */
function useNightMoment(): NightMoment | null {
  const [moment, setMoment] = useState(() => currentMoment());
  useEffect(() => {
    const id = setInterval(() => setMoment(currentMoment()), 60_000);
    return () => clearInterval(id);
  }, []);
  return moment;
}

export function SchedulePage() {
  useDocumentTitle('Beranda');
  const data = useScheduleData();
  const { isAdmin } = useSignedIn();
  const staff = useStaff(isAdmin);
  const moment = useNightMoment();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sharing, setSharing] = useState<readonly NightWithSlots[] | null>(null);
  const [replacing, setReplacing] = useState<{ night: string; studentId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftsRef = useRef<HTMLElement>(null);
  const publish = useInvalidatingMutation(publishNights);

  // Setelah tengah malam, "malam ini" masih malam kemarin sampai Subuh.
  const tonight = moment?.night ?? data.today;

  const ctx = useMemo<NightContext>(
    () => ({
      today: data.today,
      allNights: data.allNights,
      manualHistory: data.manualHistory,
      activeIds: data.activeIds,
      periods: data.periods,
      nameOf: data.nameOf,
      shiftTimes: data.shiftTimes,
      share: setSharing,
    }),
    [data],
  );

  if (data.isLoading) return <Loading />;
  if (data.error) return <Notice tone="danger">{(data.error as Error).message}</Notice>;

  const tonightNight = data.allNights.find((n) => n.night_date === tonight) ?? null;
  const drafts = data.allNights.filter((n) => n.status === 'draft' && n.night_date >= data.today);
  const later = data.allNights.filter((n) => n.night_date > tonight && n.status === 'published');
  const lastPlanned = data.allNights.filter((n) => n.night_date >= tonight).at(-1)?.night_date;
  const steps = nextSteps({
    today: data.today,
    tonight,
    nights: data.allNights,
    activeIds: data.activeIds,
    unavailableOn: (night) => unavailableOn(data.periods, night),
    hasMessage: data.templateBody.trim() !== '',
    admins:
      staff.data
        ?.filter((m) => m.is_active && m.role === 'admin')
        .map((m) => ({ name: m.full_name, hasSignedIn: m.last_sign_in_at !== null })) ?? null,
  });
  const needsReplacement = steps.some(
    (s) => s.kind === 'replace' && drafts.some((d) => d.night_date === s.night),
  );
  const replacingNight = data.allNights.find((n) => n.night_date === replacing?.night);

  function reviewDrafts() {
    draftsRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
    draftsRef.current?.focus({ preventScroll: true });
  }

  async function onApprove() {
    setError(null);
    const approved = drafts;
    try {
      await publish.mutateAsync(approved);
      toast(`Jadwal ${approved.length} malam sudah sah.`);
      setSharing(approved);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const row = (night: NightWithSlots) => (
    <NightRow
      key={night.night_date}
      night={night}
      ctx={ctx}
      open={expanded === night.night_date}
      onToggle={() => setExpanded(expanded === night.night_date ? null : night.night_date)}
    />
  );

  return (
    <div className="space-y-10">
      <section aria-labelledby="malam-ini" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <h1 id="malam-ini" className="text-[1.75rem] leading-tight font-extrabold tracking-tight">
            Jaga malam ini
          </h1>
          <p className="text-ink-soft">{formatWaDate(tonight)}</p>
        </div>
        <NextStepsPanel
          steps={steps}
          today={data.today}
          lastPlanned={lastPlanned ?? null}
          nameOf={data.nameOf}
          onCreate={() => setCreating(true)}
          onReview={reviewDrafts}
          onReplace={(night, studentId) => setReplacing({ night, studentId })}
        />
        {tonightNight?.status === 'published' ? (
          <NightDetail night={tonightNight} ctx={ctx} size="large" now={moment} />
        ) : (
          <p className="rounded-2xl border-2 border-dashed border-control px-5 py-6 text-lg">
            {tonightNight
              ? 'Jadwal malam ini masih rancangan dan belum disahkan.'
              : 'Belum ada jadwal untuk malam ini.'}
          </p>
        )}
      </section>

      {drafts.length > 0 && (
        <section
          ref={draftsRef}
          tabIndex={-1}
          aria-labelledby="rancangan"
          className="scroll-mt-4 rounded-2xl border-2 border-dashed border-control bg-paper p-4 outline-none sm:p-5"
        >
          <h2 id="rancangan" className="text-lg font-extrabold">
            Rancangan, belum berlaku
          </h2>
          <p className="text-ink-soft">
            Periksa nama-namanya. Tekan satu malam kalau ada yang perlu diganti.
          </p>
          <ol className="mt-2">{drafts.map(row)}</ol>
          <div className="mt-4" aria-live="polite">
            {error && <Notice tone="danger">{error}</Notice>}
            {needsReplacement && (
              <Notice tone="danger">
                Ada santri yang tidak bisa jaga. Cari penggantinya dulu di bagian "Yang perlu
                dikerjakan".
              </Notice>
            )}
          </div>
          <Button
            onClick={() => void onApprove()}
            disabled={publish.isPending || needsReplacement}
            className="mt-3 min-h-12 w-full text-base sm:w-auto sm:px-6"
          >
            {publish.isPending ? 'Mengesahkan…' : `Sahkan ${drafts.length} malam dan bagikan`}
          </Button>
        </section>
      )}

      <section aria-labelledby="berikutnya">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-3">
          <h2 id="berikutnya" className="text-lg font-extrabold">
            Malam berikutnya
          </h2>
          <div className="flex flex-wrap gap-2">
            {later.length > 1 && (
              <Button variant="secondary" onClick={() => setSharing(later)}>
                <Share2 className="size-4" aria-hidden /> Bagikan {later.length} malam
              </Button>
            )}
            {data.activeIds.length >= MIN_STUDENTS && !steps.some((s) => s.kind === 'create') && (
              <Button variant="secondary" onClick={() => setCreating(true)}>
                <Plus className="size-4" aria-hidden /> Buat jadwal
              </Button>
            )}
          </div>
        </div>
        {later.length === 0 ? (
          <p className="py-6 text-ink-soft">Belum ada jadwal sah setelah malam ini.</p>
        ) : (
          <ol>{later.map(row)}</ol>
        )}
      </section>

      <Dialog open={creating} onClose={() => setCreating(false)} title="Buat jadwal">
        {creating && (
          <GenerateForm
            today={data.today}
            allNights={data.allNights}
            manualHistory={data.manualHistory}
            activeIds={data.activeIds}
            periods={data.periods}
            onDone={(count) => {
              setCreating(false);
              toast(`Rancangan ${count} malam sudah jadi.`);
              // Tunggu data baru tergambar sebelum menggulir ke rancangan.
              setTimeout(reviewDrafts, 100);
            }}
          />
        )}
      </Dialog>
      {sharing && (
        <ShareDialog
          nights={sharing.map((n) => ({
            night: n.night_date,
            shifts: groupByShift(n.slots, (s) => data.nameOf(s.studentId)),
          }))}
          template={data.templateBody}
          times={data.shiftTimes}
          onClose={() => setSharing(null)}
        />
      )}
      {replacing && replacingNight && (
        <ReplaceDialog
          night={replacingNight}
          studentId={replacing.studentId}
          ctx={ctx}
          onClose={() => setReplacing(null)}
        />
      )}
    </div>
  );
}

function NightRow({
  night,
  ctx,
  open,
  onToggle,
}: {
  night: NightWithSlots;
  ctx: NightContext;
  open: boolean;
  onToggle: () => void;
}) {
  const date = new Date(`${night.night_date}T00:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('id-ID', { ...options, timeZone: 'UTC' }).format(date);
  const label = nightLabel(night.night_date, ctx.today);
  const relative = ['Malam ini', 'Besok malam'].includes(label) ? label : null;

  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="grid w-full grid-cols-[3.75rem_1fr_auto] items-center gap-3 py-3 text-left hover:bg-paper/70"
      >
        <span className="text-center leading-tight">
          <span className="block text-sm font-semibold text-ink-soft">
            {part({ weekday: 'long' })}
          </span>
          <span className="block text-[1.75rem] leading-none font-extrabold tabular-nums">
            {part({ day: 'numeric' })}
          </span>
          <span className="block text-sm text-ink-soft">{part({ month: 'short' })}</span>
        </span>
        <span className="min-w-0">
          {relative && <span className="mb-1 block text-sm font-bold text-daun">{relative}</span>}
          <PairsLine shifts={groupByShift(night.slots, (s) => ctx.nameOf(s.studentId))} />
        </span>
        <ChevronDown
          aria-hidden
          className={`size-5 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div className="pb-5 sm:pl-[4.5rem]">
          <NightDetail night={night} ctx={ctx} />
        </div>
      )}
    </li>
  );
}
