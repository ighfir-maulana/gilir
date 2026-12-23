/** Tombol pilihan (tab, jenis, status). Yang terpilih sehijau tombol utama, di semua layar.
    Tanpa animasi warna, supaya pilihan yang aktif langsung terlihat. */
const base =
  'flex min-h-11 items-center justify-center gap-2 rounded-lg border px-2 text-center font-semibold';

export const choiceButton = (selected: boolean) =>
  `${base} ${selected ? 'border-daun bg-daun text-white hover:bg-daun-strong' : 'border-control bg-paper hover:border-daun hover:bg-daun/5'}`;

/** Bentuk yang sama untuk <label> yang membungkus radio. */
export const choiceLabel = `${base} border-control bg-paper hover:border-daun hover:bg-daun/5 has-checked:border-daun has-checked:bg-daun has-checked:text-white has-checked:hover:bg-daun-strong has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink`;
