import { Plus, Share2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ShareText } from '@/components/ShareText';
import { StepList, type StepView } from '@/components/StepList';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import {
  adminStep,
  CHORE_TEMPLATE,
  CHORE_WORDS,
  incidentalTemplate,
  isIncidental,
  renderIncidentalText,
  choreTitle,
  formatDeadline,
  isOverdue,
  renderChoreText,
  groupByArea,
  renderWeeklyText,
  WEEKLY_TEMPLATE,
  roundSummary,
  type AdjustItem,
  type ChoreStep,
} from '@/lib/chores';
import { formatWaDate } from '@/lib/dates';
import { publishChoreRounds, type ChoreRound, type ChoreSettings } from '@/services/chores';
import { useInvalidatingMutation, useStaff } from '@/services/queries';
import { AdjustWeeklyDialog } from './AdjustWeeklyDialog';
import { GenerateChoreDialog } from './GenerateChoreDialog';
import { IncidentalDialog } from './IncidentalDialog';
import { ReplaceChoreDialog } from './ReplaceChoreDialog';
import { RoundDetail } from './RoundDetail';
import { RoundRow } from './RoundRow';
import type { ChoreData } from './useChoreData';

/** Beranda satu jenis piket: tugas, jadwal yang berjalan, rancangan, dan minggu berikutnya. */
export function ChoreHome({
  data,
  settings,
  steps: ownSteps,
}: {
  data: ChoreData;
  settings: ChoreSettings;
  steps: readonly ChoreStep[];
}) {
  const { isAdmin } = useSignedIn();
  const staff = useStaff(isAdmin);
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [sharing, setSharing] = useState<readonly ChoreRound[] | null>(null);
  const [replacing, setReplacing] = useState<{
    roundId: string;
    placeId: string;
    studentId: string;
  } | null>(null);
  const [adjusting, setAdjusting] = useState<readonly AdjustItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftsRef = useRef<HTMLElement>(null);
  const publish = useInvalidatingMutation(publishChoreRounds);
  const weekly = data.kind === 'weekly';
  const incidental = isIncidental(data.kind);
  const words = CHORE_WORDS[data.kind];
  /** Yang rutin dihitung per minggu, yang lain per jadwal. */
  const count = (n: number) => `${n} ${incidental ? 'jadwal' : 'minggu'}`;

  const open = data.rounds.filter((r) => !isOverdue(r, data.now));
  const drafts = open.filter((r) => r.status === 'draft');
  const [current, ...later] = open.filter((r) => r.status === 'published');
  const admins = staff.data
    ?.filter((m) => m.section === 'cleaning' && m.is_active && m.role === 'admin')
    .map((m) => ({ name: m.full_name, hasSignedIn: m.last_sign_in_at !== null }));
  const needAdmin = admins ? adminStep(admins) : null;
  const steps = needAdmin ? [...ownSteps, needAdmin] : ownSteps;
  const draftsBlocked = steps.some(
    (s) =>
      (s.kind === 'replace' && s.round.status === 'draft') ||
      (s.kind === 'adjust' && s.items.some((i) => i.round.status === 'draft')),
  );
  const canCreate =
    incidental ||
    (data.activePlaces.length > 0 && data.joiningIds.length >= data.activePlaces.length);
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
      toast(`${count(approved.length)} sudah sah.`);
      setSharing(approved);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function view(step: ChoreStep): StepView {
    switch (step.kind) {
      case 'add-places':
        return {
          title: weekly ? 'Masukkan daftar area' : 'Masukkan daftar kamar mandi',
          body: isAdmin
            ? weekly
              ? 'Sekaligus jumlah orang dan catatan tiap area. Cukup sekali.'
              : 'Sekaligus atur hari mulai dan batas waktunya. Cukup sekali.'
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
          body: `Berhalangan atau tidak ikut lagi, tetapi masih terjadwal ${step.placeId ? `di ${data.placeOf(step.placeId)}, ` : ''}${formatWaDate(step.round.starts_on)}.`,
          action: (
            <Button
              onClick={() =>
                setReplacing({
                  roundId: step.round.id,
                  placeId: step.placeId,
                  studentId: step.studentId,
                })
              }
            >
              Cari pengganti
            </Button>
          ),
        };
      case 'adjust': {
        const names = (key: 'removed' | 'added' | 'misplaced') =>
          [...new Set(step.items.flatMap((i) => i.adjustment[key]))].map(data.nameOf);
        const [removed, added, misplaced] = [names('removed'), names('added'), names('misplaced')];
        return {
          title:
            step.items.length === 1
              ? `Sesuaikan jadwal ${formatWaDate(step.items[0]!.round.starts_on)}`
              : `Sesuaikan ${step.items.length} jadwal`,
          body: [
            removed.length > 0 && `Berhalangan atau tidak ikut: ${removed.join(', ')}.`,
            misplaced.length > 0 && `Areanya tidak boleh untuk: ${misplaced.join(', ')}.`,
            added.length > 0 && `Bisa ikut tetapi belum tercantum: ${added.join(', ')}.`,
          ]
            .filter(Boolean)
            .join(' '),
          action: <Button onClick={() => setAdjusting(step.items)}>Lihat perubahannya</Button>,
        };
      }
      case 'approve':
        return {
          title: incidental
            ? `Periksa ${count(step.count)}`
            : `Periksa jadwal ${count(step.count)}`,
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
      date={round.starts_on}
      summary={roundSummary(round, data)}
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
      <section aria-labelledby="piket" className="flex flex-col gap-5">
        <h1 id="piket" className="text-[1.75rem] leading-tight font-extrabold tracking-tight">
          {choreTitle(data.kind, settings.start_weekday)}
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
              {incidental
                ? `${current.slots.length} orang.${current.starts_on === data.today ? ' Hari ini.' : ''}`
                : weekly
                  ? `${groupByArea(current.slots).length} area, ${current.slots.length} orang.`
                  : `${current.starts_on <= data.today ? 'Sedang berjalan.' : 'Belum mulai.'} Batas waktu ${formatDeadline(current)}.`}
            </p>
            <RoundDetail
              key={current.id}
              round={current}
              data={data}
              onShare={() => setSharing([current])}
            />
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-control px-5 py-6">
            <p className="text-lg">
              {drafts.length > 0
                ? 'Jadwalnya masih rancangan dan belum disahkan.'
                : incidental
                  ? `Belum ada ${words.title.toLowerCase()} yang dijadwalkan. Buat kapan saja diperlukan.`
                  : 'Belum ada jadwal yang berjalan.'}
            </p>
            {incidental && drafts.length === 0 && (
              <Button onClick={() => setCreating(true)} className="mt-3 min-h-12">
                <Plus className="size-5" aria-hidden /> Buat {words.title.toLowerCase()}
              </Button>
            )}
          </div>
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
            Periksa nama-namanya. Tekan tanggalnya kalau ada yang perlu diganti.
          </p>
          <ol className="mt-2">{drafts.map(row)}</ol>
          <div className="mt-4" aria-live="polite">
            {error && <Notice tone="danger">{error}</Notice>}
            {draftsBlocked && (
              <Notice tone="danger">
                Daftar namanya perlu disesuaikan dulu. Lihat bagian "Yang perlu dikerjakan".
              </Notice>
            )}
          </div>
          <Button
            onClick={() => void onApprove()}
            disabled={publish.isPending || draftsBlocked}
            className="mt-3 min-h-12 w-full text-base sm:w-auto sm:px-6"
          >
            {publish.isPending ? 'Mengesahkan…' : `Sahkan ${count(drafts.length)} dan bagikan`}
          </Button>
        </section>
      )}

      <section aria-labelledby="berikutnya">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-3">
          <h2 id="berikutnya" className="text-lg font-extrabold">
            {incidental ? 'Berikutnya' : 'Minggu berikutnya'}
          </h2>
          <div className="flex flex-wrap gap-2">
            {later.length > 1 && !incidental && (
              <Button variant="secondary" onClick={() => setSharing(later)}>
                <Share2 className="size-4" aria-hidden /> Bagikan {later.length} minggu
              </Button>
            )}
            {canCreate &&
              !steps.some((s) => s.kind === 'create') &&
              !(incidental && !current && drafts.length === 0) && (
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

      {creating && incidental && (
        <IncidentalDialog
          data={data}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            toast('Rancangan sudah jadi.');
            setTimeout(reviewDrafts, 100);
          }}
        />
      )}
      {creating && !incidental && (
        <GenerateChoreDialog
          data={data}
          settings={settings}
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
            text={shareText(sharing, data, settings)}
            target="grup WhatsApp"
            onShared={() => setSharing(null)}
          />
        </Dialog>
      )}
      {adjusting && (
        <AdjustWeeklyDialog items={adjusting} data={data} onClose={() => setAdjusting(null)} />
      )}
      {replacing && replacingRound && (
        <ReplaceChoreDialog
          round={replacingRound}
          placeId={replacing.placeId}
          studentId={replacing.studentId}
          data={data}
          onClose={() => setReplacing(null)}
        />
      )}
    </div>
  );
}

function shareText(
  rounds: readonly ChoreRound[],
  data: ChoreData,
  settings: ChoreSettings,
): string {
  if (data.kind === 'weekly') {
    const noteOf = new Map(data.places.map((p) => [p.id, p.note]));
    return renderWeeklyText(
      settings.template ?? WEEKLY_TEMPLATE.starter,
      rounds.map((r) => ({
        starts_on: r.starts_on,
        areas: groupByArea(r.slots).map((g) => ({
          name: data.placeOf(g.placeId),
          note: noteOf.get(g.placeId) ?? null,
          people: g.people.map(data.nameOf),
        })),
      })),
    );
  }
  if (isIncidental(data.kind)) {
    const template = settings.template ?? incidentalTemplate(data.kind).starter;
    return rounds
      .map((r) =>
        renderIncidentalText(template, {
          starts_on: r.starts_on,
          areas: groupByArea(r.slots).map((g) => ({
            name: data.placeOf(g.placeId),
            people: g.people.map(data.nameOf),
          })),
        }),
      )
      .join('\n\n');
  }
  return renderChoreText(
    settings.template ?? CHORE_TEMPLATE.starter,
    rounds.map((r) => ({
      ...r,
      lines: r.slots.map((s) => ({
        place: data.placeOf(s.placeId),
        name: data.nameOf(s.studentId),
      })),
    })),
  );
}
