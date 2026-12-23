import { Loading } from '@/components/ui';
import { describeAudit } from '@/lib/auditText';
import { useAudit } from '@/services/queries';

/** Hanya untuk admin; server membatasi isinya ke sie admin itu. */
export function AuditTrail({ nameOf }: { nameOf: (id: string) => string }) {
  const audit = useAudit(true);
  return (
    <details className="mt-8 border-y border-line">
      <summary className="min-h-14 content-center text-lg font-bold">Catatan perubahan</summary>
      {audit.isLoading ? (
        <Loading />
      ) : (
        <ul className="pb-4">
          {(audit.data ?? []).map((a) => (
            <li key={a.id} className="border-t border-line py-2.5">
              {describeAudit(a, nameOf)}
              <span className="block text-sm text-ink-soft">
                {new Intl.DateTimeFormat('id-ID', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                  timeZone: 'Asia/Jakarta',
                }).format(new Date(a.created_at))}
                {a.reason && `, alasan: ${a.reason}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
