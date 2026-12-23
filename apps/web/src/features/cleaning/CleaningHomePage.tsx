import { ChevronDown, Plus, Share2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { ShareText } from '@/components/ShareText';
import { StepList, type StepView } from '@/components/StepList';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Loading, Notice, useDocumentTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  CHORE_TEMPLATE,
  choreSteps,
  formatDeadline,
  isOverdue,
  renderChoreText,
  type ChoreStep,
} from '@/lib/chores';
import { formatWaDate } from '@/lib/dates';
import { publishChoreRounds, type ChoreRound } from '@/services/chores';
import { useInvalidatingMutation, useStaff } from '@/services/queries';
import { GenerateChoreDialog } from './GenerateChoreDialog';
import { ReplaceChoreDialog } from './ReplaceChoreDialog';
import { RoundDetail } from './RoundDetail';
import { useChoreData } from './useChoreData';

export function CleaningHomePage() {
  useDocumentTitle('Beranda');
  const data = useChoreData();
  const { isAdmin } = useSignedIn();
  const staff = useStaff(isAdmin);
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sharing, setSharing] = useState<readonly ChoreRound[] | null>(null);
  const [replacing, setReplacing] = useState<{ roundId: string; placeId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftsRef = useRef<HTMLElement>(null);
  const publish = useInvalidatingMutation(publishChoreRounds);

  if (data.isLoading) return <Loading />;
  if (data.error || !data.settings)
    return <Notice tone="danger">{data.error?.message ?? 'Data belum bisa dimuat.'}</Notice>;

  const open = data.rounds.filter((r) => !isOverdue(r, data.now));
  const drafts = open.filter((r) => r.status === 'draft');
  const [current, ...later] = open.filter((r) => r.status === 'published');
  const steps = choreSteps({
    today: data.today,
    now: data.now,
    rounds: data.rounds,
    placeCount: data.activePlaces.length,
    activeIds: data.activeIds,
    periods: data.periods,
    admins:
      staff.data
        ?.filter((m) => m.section === 'cleaning' && m.is_active && m.role === 'admin')
        .map((m) => ({ name: m.full_name, hasSignedIn: m.last_sign_in_at !== null })) ?? null,
  });
  const needsReplacement = steps.some((s) => s.kind === 'replace' && s.round.status === 'draft');
  const canCreate =
    data.activePlaces.length > 0 && data.activeIds.length >= data.activePlaces.length;
  const replacingRound = data.rounds.find((r) => r.id === replacing?.roundId);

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
      toast(`Jadwal ${approved.length} minggu sudah sah.`);
      setSharing(approved);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function view(step: ChoreStep): StepView {
    switch (step.kind) {
      case 'add-places':
        return {
          title: 'Masukkan daftar kamar mandi',
          body: isAdmin
            ? 'Sekaligus atur hari mulai dan batas waktunya. Cukup sekali.'
            : 'Daftarnya belum ada. Minta admin mengisinya di menu Atur.',
          action: isAdmin && <Button onClick={() => void navigate('/atur')}>Buka Atur</Button>,
        };
      case 'too-few-students':
        return {
          title: 'Santri belum cukup',
          body: `Ada ${step.have} santri aktif untuk ${step.need} tempat. Daftar santri diisi sie ketertiban dan keamanan.`,
          action: null,
        };
      case 'replace':
        return {
          title: `${data.nameOf(step.studentId)} perlu diganti`,
          body: `Berhalangan atau sudah keluar, tetapi masih terjadwal di ${data.placeOf(step.placeId)}, ${formatWaDate(step.round.starts_on)}.`,
          action: (
            <Button onClick={() => setReplacing({ roundId: step.round.id, placeId: step.placeId })}>
              Cari pengganti
            </Button>
          ),
        };
      case 'approve':
        return {
          title: `Periksa jadwal ${step.count} minggu`,
          body: 'Rancangannya sudah jadi. Lihat nama-namanya di bawah, lalu sahkan supaya berlaku.',
          action: <Button onClick={reviewDrafts}>Lihat rancangan</Button>,
        };
      case 'create':
        return {
          title: step.lastPlanned ? 'Jadwal hampir habis' : 'Buat jadwal',
          body: step.lastPlanned
            ? `Jadwal hanya sampai ${formatWaDate(step.lastPlanned)}. Buat untuk minggu berikutnya.`
            : 'Belum ada jadwal. Pembagiannya otomatis, Anda tinggal memeriksa.',
          action: <Button onClick={() => setCreating(true)}>Buat jadwal</Button>,
        };
      case 'add-admin':
        return step.waitingFor
          ? {
              title: `${step.waitingFor} belum pernah masuk`,
              body: 'Minta ia membuka tautannya. Kalau sudah lewat 1 jam, buatkan tautan baru.',
              action: <Button onClick={() => void navigate('/pengurus')}>Buka Pengurus</Button>,
            }
          : {
              title: 'Tambahkan admin kedua',
              body: 'Baru Anda yang bisa masuk sebagai admin. Kalau Anda lupa kata sandi atau pindah, tidak ada yang bisa membantu.',
              action: (
                <Button onClick={() => void navigate('/pengurus?tambah=1')}>Tambah admin</Button>
              ),
            };
    }
  }

  const row = (round: ChoreRound) => (
    <RoundRow
      key={round.id}
      round={round}
      summary={round.slots.map((s) => data.nameOf(s.studentId)).join(', ')}
      open={expanded === round.id}
      onToggle={() => setExpanded(expanded === round.id ? null : round.id)}
    >
      <RoundDetail
        round={round}
        data={data}
        onShare={round.status === 'published' ? () => setSharing([round]) : undefined}
      />
    </RoundRow>
  );

  return (
    <div className="space-y-10">
      <section aria-labelledby="kuras" className="flex flex-col gap-5">
        <h1 id="kuras" className="text-[1.75rem] leading-tight font-extrabold tracking-tight">
          Kuras kamar mandi
        </h1>
        <StepList
          steps={steps.map(view)}
          done={
            open.length > 0 ? `Jadwal siap sampai ${formatWaDate(open.at(-1)!.starts_on)}.` : null
          }
        />
        {current ? (
          <div className="rounded-2xl bg-paper p-4 sm:p-5">
            <h2 className="text-xl leading-snug font-extrabold">
              {formatWaDate(current.starts_on)}
            </h2>
            <p className="mb-2 text-ink-soft">
              {current.starts_on <= data.today ? 'Sedang berjalan. ' : 'Belum mulai. '}
              Batas waktu {formatDeadline(current)}.
            </p>
            <RoundDetail
              key={current.id}
              round={current}
              data={data}
              onShare={() => setSharing([current])}
            />
          </div>
        ) : (
          <p className="rounded-2xl border-2 border-dashed border-control px-5 py-6 text-lg">
            {drafts.length > 0
              ? 'Jadwalnya masih rancangan dan belum disahkan.'
              : 'Belum ada jadwal yang berjalan.'}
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
            Periksa nama-namanya. Tekan satu minggu kalau ada yang perlu diganti.
          </p>
          <ol className="mt-2">{drafts.map(row)}</ol>
          <div className="mt-4" aria-live="polite">
            {error && <Notice tone="danger">{error}</Notice>}
            {needsReplacement && (
              <Notice tone="danger">
                Ada santri yang berhalangan. Cari penggantinya dulu di bagian "Yang perlu
                dikerjakan".
              </Notice>
            )}
          </div>
          <Button
            onClick={() => void onApprove()}
            disabled={publish.isPending || needsReplacement}
            className="mt-3 min-h-12 w-full text-base sm:w-auto sm:px-6"
          >
            {publish.isPending ? 'Mengesahkan…' : `Sahkan ${drafts.length} minggu dan bagikan`}
          </Button>
        </section>
      )}

      <section aria-labelledby="berikutnya">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-3">
          <h2 id="berikutnya" className="text-lg font-extrabold">
            Minggu berikutnya
          </h2>
          <div className="flex flex-wrap gap-2">
            {later.length > 1 && (
              <Button variant="secondary" onClick={() => setSharing(later)}>
                <Share2 className="size-4" aria-hidden /> Bagikan {later.length} minggu
              </Button>
            )}
            {canCreate && !steps.some((s) => s.kind === 'create') && (
              <Button variant="secondary" onClick={() => setCreating(true)}>
                <Plus className="size-4" aria-hidden /> Buat jadwal
              </Button>
            )}
          </div>
        </div>
        {later.length === 0 ? (
          <p className="py-6 text-ink-soft">Belum ada jadwal sah setelah ini.</p>
        ) : (
          <ol>{later.map(row)}</ol>
        )}
      </section>

      {creating && (
        <GenerateChoreDialog
          data={data}
          settings={data.settings}
          onClose={() => setCreating(false)}
          onDone={(count) => {
            setCreating(false);
            toast(`Rancangan ${count} minggu sudah jadi.`);
            // Tunggu data baru tergambar sebelum menggulir ke rancangan.
            setTimeout(reviewDrafts, 100);
          }}
        />
      )}
      {sharing && (
        <Dialog open onClose={() => setSharing(null)} title="Bagikan ke grup WhatsApp">
          <ShareText
            text={renderChoreText(
              data.settings.template ?? CHORE_TEMPLATE.starter,
              sharing.map((r) => ({
                ...r,
                lines: r.slots.map((s) => ({
                  place: data.placeOf(s.placeId),
                  name: data.nameOf(s.studentId),
                })),
              })),
            )}
            target="grup WhatsApp"
            onShared={() => setSharing(null)}
          />
        </Dialog>
      )}
      {replacing && replacingRound && (
        <ReplaceChoreDialog
          round={replacingRound}
          placeId={replacing.placeId}
          data={data}
          onClose={() => setReplacing(null)}
        />
      )}
    </div>
  );
}

function RoundRow({
  round,
  summary,
  open,
  onToggle,
  children,
}: {
  round: ChoreRound;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <li className="border-b border-line">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-3 text-left hover:bg-paper/70"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{formatWaDate(round.starts_on)}</span>
          <span className="block text-ink-soft">{summary}</span>
        </span>
        <ChevronDown
          aria-hidden
          className={`size-5 shrink-0 text-ink-soft transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="pb-5">{children}</div>}
    </li>
  );
}
