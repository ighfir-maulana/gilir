/** Aturan kata sandi (SEC-6), sama dengan pengaturan Supabase Auth. */
const RULES: readonly { label: string; test: (value: string) => boolean }[] = [
  { label: '12 huruf atau lebih', test: (v) => v.length >= 12 },
  { label: 'Ada huruf kecil', test: (v) => /[a-z]/.test(v) },
  { label: 'Ada huruf besar', test: (v) => /[A-Z]/.test(v) },
  { label: 'Ada angka', test: (v) => /\d/.test(v) },
];

export const checkPassword = (value: string) =>
  RULES.map(({ label, test }) => ({ label, met: test(value) }));
