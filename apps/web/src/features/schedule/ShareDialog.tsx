import { ShareText } from '@/components/ShareText';
import { Dialog } from '@/components/ui';
import { renderSummary, renderTemplate, type ShiftTimes } from '@/lib/waTemplate';
import type { NightForMessage } from '@/lib/waTemplate';

/** FR-5.2 & FR-5.3: pengumuman satu malam, atau ringkasan beberapa malam. */
export function ShareDialog({
  nights,
  template,
  times,
  onClose,
}: {
  nights: readonly NightForMessage[];
  template: string;
  times: ShiftTimes;
  onClose: () => void;
}) {
  const single = nights.length === 1;
  const hasTemplate = template.trim() !== '';
  const text =
    single && hasTemplate
      ? renderTemplate(template, nights[0]!, times)
      : renderSummary(nights, times);

  return (
    <Dialog open onClose={onClose} title="Bagikan ke grup WhatsApp">
      {!single && (
        <p className="mb-3 text-ink-soft">
          Ringkasan {nights.length} malam. Pengumuman lengkap tiap malam bisa dibagikan dari
          Beranda.
        </p>
      )}
      <ShareText text={text} target="grup WhatsApp" onShared={onClose} />
    </Dialog>
  );
}
