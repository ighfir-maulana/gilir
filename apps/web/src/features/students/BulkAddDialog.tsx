import { useState, type FormEvent } from 'react';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Notice } from '@/components/ui';
import { parseNames } from '@/lib/names';
import { createStudents } from '@/services/api';
import { useInvalidatingMutation } from '@/services/queries';

/** FR-2.1: satu atau banyak santri lewat formulir yang sama; hasil bacaannya terlihat dulu. */
export function BulkAddDialog({
  existing,
  onClose,
}: {
  existing: readonly string[];
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const save = useInvalidatingMutation(createStudents);
  const { fresh, duplicates, tooLong } = parseNames(text, existing);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync(fresh);
      toast(`${fresh.length} santri ditambahkan.`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Dialog open onClose={onClose} title="Tambah santri">
      <form onSubmit={onSubmit}>
        <label className="block">
          <span className="font-semibold">Nama panggilan, satu nama per baris</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'Contoh:\nBudi\nAhmad\nCandra'}
            aria-describedby="petunjuk-nama"
            className="mt-1 block w-full rounded-lg border border-control p-3 text-base"
          />
        </label>
        <p id="petunjuk-nama" className="mt-1 text-sm text-ink-soft">
          Bisa ditempel dari WhatsApp atau Excel. Nomor urut di depan nama dibuang otomatis.
        </p>
        <div className="mt-3 space-y-2" aria-live="polite">
          {fresh.length > 0 && (
            <p>
              <strong>{fresh.length} santri akan ditambahkan:</strong> {fresh.join(', ')}.
            </p>
          )}
          {duplicates.length > 0 && (
            <Notice tone="warn">
              Dilewati karena namanya sudah ada: {duplicates.join(', ')}. Kalau orangnya berbeda,
              bedakan namanya, misalnya "Budi B".
            </Notice>
          )}
          {tooLong.length > 0 && (
            <Notice tone="warn">
              Dilewati karena lebih dari 40 huruf:{' '}
              {tooLong.map((n) => `${n.slice(0, 20)}…`).join(', ')}. Tulis satu nama per baris.
            </Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <Button
          type="submit"
          className="mt-4 min-h-12 w-full text-base"
          disabled={fresh.length === 0 || save.isPending}
        >
          {save.isPending
            ? 'Menyimpan…'
            : fresh.length === 0
              ? 'Tulis nama dulu'
              : `Tambahkan ${fresh.length} santri`}
        </Button>
        <p className="mt-2 text-center text-sm text-ink-soft">
          Santri baru ikut mendapat giliran di jadwal berikutnya.
        </p>
      </form>
    </Dialog>
  );
}
