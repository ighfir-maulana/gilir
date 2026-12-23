import { Share2, Trash2, UserRoundPen } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice, SelectField } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { formatWaDate } from '@/lib/dates';
import { unavailableBetween } from '@/services/api';
import { deleteChoreRounds, type ChoreRound } from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import { ReplaceChoreDialog } from './ReplaceChoreDialog';
import { RoundTable } from './RoundTable';
import type { ChoreData } from './useChoreData';

const DELETE_REASONS = ['Tanggalnya salah', 'Piketnya tidak jadi', 'Salah catat'] as const;

/** Isi satu putaran beserta tindakannya. */
export function RoundDetail({
  round,
  data,
  onShare,
}: {
  round: ChoreRound;
  data: ChoreData;
  onShare?: (() => void) | undefined;
}) {
  const { isAdmin } = useSignedIn();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState<string>(DELETE_REASONS[0]);
  const [error, setError] = useState<string | null>(null);
  const remove = useInvalidatingMutation(deleteChoreRounds);

  const isDraft = round.status === 'draft';
  const isPast = round.due_on < data.today;
  const canEdit = isAdmin || !isPast;
  const canDelete = isAdmin || isDraft;

  async function onDelete() {
    setError(null);
    try {
      await remove.mutateAsync({ rounds: [round], reason });
      toast(isDraft ? 'Rancangan dihapus.' : 'Jadwal dihapus.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div>
      <RoundTable
        round={round}
        data={data}
        {...(!isPast && {
          awayIds: unavailableBetween(data.periods, round.starts_on, round.due_on),
        })}
        {...(editing && { onReplace: setReplacing })}
      />
      <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">
        {onShare && (
          <Button onClick={onShare} className="min-h-12 sm:min-h-11">
            <Share2 className="size-5" aria-hidden /> Bagikan ke WhatsApp
          </Button>
        )}
        {canEdit && (
          <Button
            variant="secondary"
            aria-pressed={editing}
            onClick={() => setEditing((v) => !v)}
            className="min-h-12 sm:min-h-11"
          >
            <UserRoundPen className="size-5" aria-hidden />
            {editing ? 'Selesai mengganti' : isPast ? 'Koreksi nama' : 'Ganti santri'}
          </Button>
        )}
        {canDelete && (
          <Button variant="quiet" onClick={() => setDeleting(true)}>
            <Trash2 className="size-4" aria-hidden />
            {isDraft ? 'Hapus rancangan ini' : 'Hapus jadwal ini'}
          </Button>
        )}
      </div>
      {editing && (
        <p className="mt-2 text-ink-soft" role="status">
          Tekan <strong>Ganti</strong> di samping nama yang{' '}
          {isPast ? 'ternyata tidak bertugas' : 'berhalangan'}.
        </p>
      )}

      {replacing && (
        <ReplaceChoreDialog
          round={round}
          placeId={replacing}
          data={data}
          onDone={() => setEditing(false)}
          onClose={() => setReplacing(null)}
        />
      )}
      {deleting && (
        <Dialog
          open
          onClose={() => setDeleting(false)}
          title={`Hapus ${isDraft ? 'rancangan' : 'jadwal'} ${formatWaDate(round.starts_on)}?`}
        >
          <p className="text-ink-soft">
            {isDraft
              ? 'Susunan namanya hilang, tetapi Anda bisa membuat jadwal baru kapan saja.'
              : 'Nama-nama di sini tidak lagi dihitung sudah mendapat giliran. Kalau hanya satu orang yang berhalangan, cukup pakai "Ganti santri".'}
          </p>
          {!isDraft && (
            <div className="mt-4">
              <SelectField
                label="Alasan"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                {DELETE_REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </SelectField>
            </div>
          )}
          {error && (
            <div className="mt-3">
              <Notice tone="danger">{error}</Notice>
            </div>
          )}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Tidak jadi
            </Button>
            <Button variant="danger" disabled={remove.isPending} onClick={() => void onDelete()}>
              Ya, hapus
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
