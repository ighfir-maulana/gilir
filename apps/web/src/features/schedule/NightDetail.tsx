import { type Assignment, validateNight } from '@gilir/scheduler';
import { Share2, Trash2, Undo2, UserRoundPen } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NightBand } from '@/components/NightBand';
import { useToast } from '@/components/Toast';
import { Button, ConfirmDialog, Notice } from '@/components/ui';
import type { NightMoment } from '@/lib/nightClock';
import { unavailableOn } from '@/lib/absences';
import {
  deleteDraft,
  unpublishNight,
  type NightWithSlots,
  type Unavailability,
} from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';
import { ReplaceDialog } from './ReplaceDialog';
import { groupByShift, toAssignments } from './useScheduleData';

export interface NightContext {
  readonly today: string;
  readonly allNights: readonly NightWithSlots[];
  readonly manualHistory: readonly Assignment[];
  readonly activeIds: readonly string[];
  readonly periods: readonly Unavailability[];
  readonly nameOf: (id: string) => string;
  readonly shiftTimes: Record<1 | 2 | 3, string>;
  readonly share: (nights: readonly NightWithSlots[]) => void;
}

/** Pita satu malam beserta tindakannya: bagikan, ganti santri, dan pembatalan. */
export function NightDetail({
  night,
  ctx,
  size,
  now,
}: {
  night: NightWithSlots;
  ctx: NightContext;
  size?: 'regular' | 'large';
  now?: NightMoment | null;
}) {
  const toast = useToast();
  const isDraft = night.status === 'draft';
  const [editing, setEditing] = useState(false);
  const [replaceFor, setReplaceFor] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useInvalidatingMutation((n: NightWithSlots) =>
    n.status === 'draft' ? deleteDraft(n) : unpublishNight(n.night_date, 'Pengesahan dibatalkan'),
  );

  const report = useMemo(
    () =>
      validateNight({
        night: night.night_date,
        slots: night.slots,
        activeStudentIds: ctx.activeIds,
        unavailableIds: unavailableOn(ctx.periods, night.night_date),
        otherNights: [
          ...ctx.manualHistory,
          ...toAssignments(ctx.allNights.filter((n) => n.night_date !== night.night_date)),
        ],
      }),
    [night, ctx.activeIds, ctx.periods, ctx.allNights, ctx.manualHistory],
  );

  async function onCancel() {
    setError(null);
    try {
      await cancel.mutateAsync(night);
      toast(isDraft ? 'Rancangan dihapus.' : 'Pengesahan dibatalkan.');
    } catch (e) {
      setError((e as Error).message);
    }
    setConfirming(false);
  }

  return (
    <div>
      <NightBand
        shifts={groupByShift(night.slots, (s) => ({
          studentId: s.studentId,
          name: ctx.nameOf(s.studentId),
        }))}
        times={ctx.shiftTimes}
        warnings={isDraft ? report.soft : []}
        now={now ?? null}
        size={size ?? 'regular'}
        {...(editing && { onSwap: setReplaceFor })}
      />

      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
        {!isDraft && (
          <Button onClick={() => ctx.share([night])} className="min-h-12 sm:min-h-11">
            <Share2 className="size-5" aria-hidden /> Bagikan ke WhatsApp
          </Button>
        )}
        <Button
          variant="secondary"
          aria-pressed={editing}
          onClick={() => setEditing((v) => !v)}
          className="min-h-12 sm:min-h-11"
        >
          <UserRoundPen className="size-5" aria-hidden />
          {editing ? 'Selesai mengganti' : 'Ganti santri'}
        </Button>
        {night.night_date >= ctx.today && (
          <Button variant={isDraft ? 'danger' : 'quiet'} onClick={() => setConfirming(true)}>
            {isDraft ? (
              <Trash2 className="size-4" aria-hidden />
            ) : (
              <Undo2 className="size-4" aria-hidden />
            )}
            {isDraft ? 'Hapus rancangan ini' : 'Batalkan pengesahan'}
          </Button>
        )}
      </div>
      {editing && (
        <p className="mt-2 text-ink-soft" role="status">
          Tekan <strong>Ganti</strong> di samping nama yang berhalangan.
        </p>
      )}

      {replaceFor && (
        <ReplaceDialog
          night={night}
          studentId={replaceFor}
          ctx={ctx}
          onDone={() => setEditing(false)}
          onClose={() => setReplaceFor(null)}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={isDraft ? 'Hapus rancangan malam ini?' : 'Batalkan pengesahan malam ini?'}
          confirmLabel={isDraft ? 'Ya, hapus' : 'Ya, batalkan'}
          busy={cancel.isPending}
          onConfirm={() => void onCancel()}
          onClose={() => setConfirming(false)}
        >
          {isDraft
            ? 'Susunan namanya hilang, tetapi Anda bisa membuat jadwal baru kapan saja.'
            : 'Jadwalnya kembali menjadi rancangan dan tidak dihitung sebagai giliran. Kalau hanya satu orang yang berhalangan, cukup pakai "Ganti santri".'}
        </ConfirmDialog>
      )}
    </div>
  );
}
