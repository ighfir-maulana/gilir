import { ChevronRight, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Button, Loading, Notice, PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { formatWaDate } from '@/lib/dates';
import { SECTION_LABEL } from '@/lib/sections';
import type { StaffMember } from '@/services/api';
import { useStaff } from '@/services/queries';
import { AccessLinkDialog, type IssuedLink } from './AccessLinkDialog';
import { AddStaffDialog } from './AddStaffDialog';
import { StaffDialog } from './StaffDialog';

const wibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' });

function lastSeen(member: StaffMember): string {
  if (!member.last_sign_in_at) return 'Belum pernah masuk';
  return `Terakhir masuk ${formatWaDate(wibDate.format(new Date(member.last_sign_in_at)))}`;
}

/** FR-1.3: siapa yang bisa masuk, dan serah terima admin tanpa bantuan orang IT. */
export function StaffPage() {
  const { session, section } = useSignedIn();
  const staff = useStaff(true);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [former, setFormer] = useState<StaffMember | null>(null);
  const [link, setLink] = useState<IssuedLink | null>(null);
  const adding = params.has('tambah') || former !== null;

  function closeAdd() {
    setFormer(null);
    setParams({}, { replace: true });
  }

  if (staff.isPending) return <Loading />;
  if (staff.isError) return <Notice tone="danger">{staff.error.message}</Notice>;

  const active = staff.data.filter((m) => m.is_active);
  const past = staff.data.filter((m) => !m.is_active);

  return (
    <div className="max-w-2xl">
      <PageTitle
        action={
          <Button onClick={() => setParams({ tambah: '1' }, { replace: true })}>
            <UserPlus className="size-5" aria-hidden /> Tambah pengurus
          </Button>
        }
      >
        Pengurus
      </PageTitle>

      <ul className="divide-y divide-line rounded-2xl border border-line bg-paper">
        {active.map((m) => (
          <li key={m.user_id}>
            <button
              type="button"
              onClick={() => setEditing(m)}
              className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-kain sm:px-5"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {m.full_name}
                  {m.user_id === session.user.id && ' (Anda)'}
                </span>
                <span className="block text-sm text-ink-soft">
                  {m.role === 'admin' ? 'Admin' : 'Operator'}
                  {m.section !== section && ` sie ${SECTION_LABEL[m.section]}`}. {lastSeen(m)}
                </span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-ink-soft" aria-hidden />
            </button>
          </li>
        ))}
      </ul>

      <section aria-labelledby="ganti-admin" className="mt-8">
        <h2 id="ganti-admin" className="text-lg font-extrabold">
          Cara ganti admin
        </h2>
        <ol className="mt-2 list-decimal space-y-2 pl-6">
          <li>Tekan "Tambah pengurus", lalu kirim tautannya ke admin baru.</li>
          <li>Admin baru membuka tautan itu dan membuat kata sandinya sendiri.</li>
          <li>
            Admin baru membuka halaman ini, menekan nama admin lama, lalu "Akhiri tugas". Langkah
            ini sengaja dilakukan admin baru, supaya pasti ia sudah bisa masuk.
          </li>
        </ol>
      </section>

      {past.length > 0 && (
        <details className="mt-8 border-y border-line">
          <summary className="min-h-14 content-center font-bold">
            Pernah bertugas ({past.length})
          </summary>
          <ul className="space-y-2 pb-4">
            {past.map((m) => (
              <li key={m.user_id} className="flex items-center justify-between gap-3">
                <span>{m.full_name}</span>
                <Button variant="secondary" onClick={() => setFormer(m)}>
                  Daftarkan lagi<span className="sr-only"> {m.full_name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {adding && (
        <AddStaffDialog
          former={former}
          onClose={closeAdd}
          onIssued={(issued) => {
            closeAdd();
            setLink(issued);
          }}
        />
      )}
      {editing && (
        <StaffDialog
          member={editing}
          isSelf={editing.user_id === session.user.id}
          onClose={() => setEditing(null)}
          onIssued={(issued) => {
            setEditing(null);
            setLink(issued);
          }}
        />
      )}
      {link && <AccessLinkDialog link={link} onClose={() => setLink(null)} />}
    </div>
  );
}
