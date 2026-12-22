import { useState } from 'react';
import { useToast } from '@/components/Toast';
import { Button, ConfirmDialog, Dialog, Notice } from '@/components/ui';
import { buildAccessUrl } from '@/lib/accessLink';
import { createAccessLink, updateStaff, type StaffMember } from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';
import type { IssuedLink } from './AccessLinkDialog';

export function StaffDialog({
  member,
  isSelf,
  onIssued,
  onClose,
}: {
  member: StaffMember;
  isSelf: boolean;
  onIssued: (link: IssuedLink) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutate = useInvalidatingMutation(async (action: () => Promise<void>) => action());
  const nextRole = member.role === 'admin' ? 'operator' : 'admin';

  async function run(action: () => Promise<void>) {
    setError(null);
    try {
      await mutate.mutateAsync(action);
    } catch (e) {
      setEnding(false);
      setError((e as Error).message);
    }
  }

  const issueLink = () =>
    run(async () => {
      const url = buildAccessUrl(window.location.origin, await createAccessLink(member.user_id));
      if (isSelf) window.location.assign(url);
      else onIssued({ name: member.full_name, email: member.email, url });
    });

  const save = (patch: Parameters<typeof updateStaff>[1], done: string) =>
    run(async () => {
      await updateStaff(member.user_id, patch);
      toast(done);
      onClose();
    });

  if (ending) {
    return (
      <ConfirmDialog
        title={`Akhiri tugas ${member.full_name}?`}
        confirmLabel="Akhiri tugas"
        busy={mutate.isPending}
        onConfirm={() => void save({ is_active: false }, `Tugas ${member.full_name} diakhiri.`)}
        onClose={() => setEnding(false)}
      >
        <p>
          {member.full_name} langsung tidak bisa membuka aplikasi lagi. Jadwal dan riwayat yang ia
          buat tetap ada, dan ia bisa didaftarkan lagi kapan saja.
        </p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={member.full_name}>
      <p className="break-all text-ink-soft">
        {member.role === 'admin' ? 'Admin' : 'Operator'}, {member.email}
      </p>
      {error && (
        <div className="mt-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      <div className="mt-4 grid gap-2">
        <Button onClick={() => void issueLink()} disabled={mutate.isPending} className="min-h-12">
          {isSelf ? 'Ganti kata sandi saya' : 'Buat tautan masuk'}
        </Button>
        {!isSelf && (
          <>
            <p className="mb-2 text-sm text-ink-soft">
              Untuk yang lupa kata sandi, atau yang tautan pertamanya sudah tidak berlaku.
            </p>
            <Button
              variant="secondary"
              disabled={mutate.isPending}
              onClick={() =>
                void save({ role: nextRole }, `${member.full_name} sekarang ${nextRole}.`)
              }
            >
              Jadikan {nextRole}
            </Button>
            <Button variant="danger" disabled={mutate.isPending} onClick={() => setEnding(true)}>
              Akhiri tugas
            </Button>
          </>
        )}
      </div>
      {isSelf && (
        <p className="mt-4 text-ink-soft">
          Mau berhenti jadi pengurus? Minta admin lain mengakhiri tugas Anda dari halaman ini.
        </p>
      )}
    </Dialog>
  );
}
