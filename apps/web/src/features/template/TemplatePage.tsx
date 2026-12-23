import { TemplateEditor } from '@/components/TemplateEditor';
import { Loading, Notice, PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { todayWib } from '@/lib/dates';
import { NIGHT_TEMPLATE, renderTemplate } from '@/lib/waTemplate';
import { saveTemplate } from '@/services/api';
import { useInvalidatingMutation, useShiftTimes, useTemplate } from '@/services/queries';

const SAMPLE = { 1: ['Ahmad', 'Budi'], 2: ['Candra', 'Dimas'], 3: ['Eko', 'Fajar'] } as const;

/** FR-5.1: teks pengumuman jaga malam. */
export function TemplatePage() {
  const { isAdmin } = useSignedIn();
  const template = useTemplate();
  const times = useShiftTimes();
  const save = useInvalidatingMutation(saveTemplate);

  if (template.isLoading || times.isLoading) return <Loading />;
  if (template.error) return <Notice tone="danger">{template.error.message}</Notice>;

  return (
    <TemplateEditor
      saved={template.data?.body ?? ''}
      version={template.data?.updated_at ?? null}
      spec={NIGHT_TEMPLATE}
      canEdit={isAdmin}
      preview={(body) =>
        renderTemplate(
          body,
          { night: todayWib(), shifts: SAMPLE },
          times.data ?? { 1: '', 2: '', 3: '' },
        )
      }
      save={save.mutateAsync}
      header={(action) => (
        <>
          <PageTitle action={action}>Teks pengumuman WhatsApp</PageTitle>
          <p className="-mt-3 mb-5 max-w-prose text-ink-soft">
            Teks ini dipakai setiap kali Anda membagikan jadwal satu malam. Tanggal dan nama diisi
            otomatis.{!isAdmin && ' Hanya admin yang bisa mengubahnya.'}
          </p>
        </>
      )}
    />
  );
}
