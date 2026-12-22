export interface AccessToken {
  readonly token: string;
  readonly type: 'invite' | 'recovery';
}

export const ACTIVATION_PATH = '/aktivasi';

/**
 * Token ditaruh setelah tanda `#`: bagian itu tidak pernah dikirim ke server, jadi tidak masuk
 * log dan tidak terpakai oleh pratinjau tautan WhatsApp.
 */
export function buildAccessUrl(origin: string, { token, type }: AccessToken): string {
  return `${origin}${ACTIVATION_PATH}#${new URLSearchParams({ token, type })}`;
}

export function parseAccessHash(hash: string): AccessToken | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const token = params.get('token');
  const type = params.get('type');
  if (!token || (type !== 'invite' && type !== 'recovery')) return null;
  return { token, type };
}

export function accessMessage(input: {
  name: string;
  email: string;
  url: string;
  origin: string;
  orgName: string;
}): string {
  return [
    `Assalamu'alaikum ${input.name}. Ini tautan untuk masuk ke aplikasi Jaga Malam ${input.orgName}.`,
    `Buka, lalu buat kata sandi Anda sendiri:\n${input.url}`,
    'Tautan ini berlaku 1 jam dan hanya bisa dipakai sekali. Jangan diteruskan ke orang lain.',
    `Berikutnya cukup masuk di ${input.origin} dengan email ${input.email}.`,
  ].join('\n\n');
}
