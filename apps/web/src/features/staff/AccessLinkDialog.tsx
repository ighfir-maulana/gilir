import { ShareText } from '@/components/ShareText';
import { Dialog } from '@/components/ui';
import { accessMessage } from '@/lib/accessLink';
import { env } from '@/lib/env';

export interface IssuedLink {
  readonly name: string;
  readonly email: string;
  readonly url: string;
}

export function AccessLinkDialog({ link, onClose }: { link: IssuedLink; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title={`Kirim tautan ke ${link.name}`}>
      <p className="mb-3 text-ink-soft">
        Kirim langsung ke {link.name}, jangan ke grup. Siapa pun yang membukanya lebih dulu bisa
        masuk atas nama {link.name}.
      </p>
      <ShareText
        text={accessMessage({
          ...link,
          origin: window.location.origin,
          orgName: env.VITE_ORG_NAME,
        })}
        target={`chat WhatsApp ${link.name}`}
        onShared={onClose}
      />
    </Dialog>
  );
}
