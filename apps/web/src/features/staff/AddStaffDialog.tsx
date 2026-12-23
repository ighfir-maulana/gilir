import { useState, type FormEvent } from 'react';
import { Button, Dialog, Field, Notice, SelectField } from '@/components/ui';
import { buildAccessUrl } from '@/lib/accessLink';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { SECTION_LABEL } from '@/lib/sections';
import { inviteStaff, type StaffMember, type StaffRole, type StaffSection } from '@/services/api';
import { useInvalidatingMutation, useManageableSections } from '@/services/queries';
import type { IssuedLink } from './AccessLinkDialog';

const ROLES: readonly { value: StaffRole; label: string; body: string }[] = [
  {
    value: 'admin',
    label: 'Admin',
    body: 'Bisa semuanya, termasuk mengubah teks WA dan mengatur pengurus.',
  },
  {
    value: 'operator',
    label: 'Operator',
    body: 'Mengatur jadwal dan izin, tanpa teks WA dan pengurus.',
  },
];

export function AddStaffDialog({
  former,
  onIssued,
  onClose,
}: {
  /** Diisi bila mendaftarkan lagi pengurus lama. */
  former: StaffMember | null;
  onIssued: (link: IssuedLink) => void;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const { section: mySection } = useSignedIn();
  const sections = useManageableSections().data ?? [mySection];
  const invite = useInvalidatingMutation(inviteStaff);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const input = {
      full_name: String(form.get('full_name')).trim(),
      email: String(form.get('email')).trim().toLowerCase(),
      role: String(form.get('role')) as StaffRole,
      section: (form.get('section') as StaffSection | null) ?? mySection,
    };
    try {
      const access = await invite.mutateAsync(input);
      onIssued({
        name: input.full_name,
        email: input.email,
        url: buildAccessUrl(window.location.origin, access),
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Tambah pengurus">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          label="Nama"
          name="full_name"
          defaultValue={former?.full_name}
          maxLength={100}
          autoComplete="off"
          required
        />
        <Field
          label="Email miliknya"
          name="email"
          type="email"
          defaultValue={former?.email}
          autoComplete="off"
          hint="Dipakai untuk masuk. Satu email untuk satu orang, jangan berbagi akun."
          required
        />
        {/* Muncul hanya selama sie lain belum punya admin yang pernah masuk. */}
        {sections.length > 1 && (
          <SelectField label="Sie" name="section" defaultValue={former?.section ?? mySection}>
            {sections.map((s) => (
              <option key={s} value={s}>
                {SECTION_LABEL[s]}
              </option>
            ))}
          </SelectField>
        )}
        <fieldset>
          <legend className="text-sm font-semibold">Tugasnya</legend>
          <div className="mt-1 space-y-2">
            {ROLES.map((r) => (
              <label
                key={r.value}
                className="flex cursor-pointer gap-3 rounded-lg border border-control p-3 has-checked:border-daun has-checked:bg-daun/5"
              >
                <input
                  type="radio"
                  name="role"
                  value={r.value}
                  defaultChecked={r.value === (former?.role ?? 'admin')}
                  className="mt-1 size-5 shrink-0 accent-daun"
                />
                <span>
                  <span className="block font-semibold">{r.label}</span>
                  <span className="block text-sm text-ink-soft">{r.body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" disabled={invite.isPending} className="min-h-12 w-full">
          {invite.isPending ? 'Membuat tautan…' : 'Buat tautan masuk'}
        </Button>
      </form>
    </Dialog>
  );
}
