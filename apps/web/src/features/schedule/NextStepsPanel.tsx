import { CircleCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';
import { formatWaDate } from '@/lib/dates';
import { MIN_STUDENTS, type NextStep } from '@/lib/nextSteps';

/** Satu tempat untuk menjawab "sekarang saya harus apa?". Tugas teratas paling mendesak. */
export function NextStepsPanel({
  steps,
  today,
  lastPlanned,
  nameOf,
  onCreate,
  onReview,
  onReplace,
}: {
  steps: readonly NextStep[];
  today: string;
  lastPlanned: string | null;
  nameOf: (id: string) => string;
  onCreate: () => void;
  onReview: () => void;
  onReplace: (night: string, studentId: string) => void;
}) {
  const navigate = useNavigate();
  const { isAdmin } = useSignedIn();

  if (steps.length === 0) {
    return (
      <p className="flex items-center gap-2 text-daun-strong">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        <span>
          Semua beres.
          {lastPlanned && ` Jadwal sudah siap sampai ${formatWaDate(lastPlanned)}.`}
        </span>
      </p>
    );
  }

  function render(step: NextStep): { title: string; body: ReactNode; action: ReactNode } {
    switch (step.kind) {
      case 'add-students':
        return {
          title: step.have === 0 ? 'Masukkan nama santri' : 'Tambah santri lagi',
          body:
            step.have === 0
              ? 'Tempel daftar nama dari WhatsApp atau Excel. Jadwal dibuat dari daftar ini.'
              : `Baru ada ${step.have} santri aktif. Perlu paling sedikit ${MIN_STUDENTS} supaya tidak ada yang jaga dua malam berturut-turut.`,
          action: (
            <Button onClick={() => void navigate('/santri?tambah=1')}>Masukkan santri</Button>
          ),
        };
      case 'replace':
        return {
          title: `${nameOf(step.studentId)} perlu diganti`,
          body: `Sedang izin atau sudah keluar, tetapi masih terjadwal ${step.night === today ? 'malam ini' : formatWaDate(step.night)}.`,
          action: (
            <Button onClick={() => onReplace(step.night, step.studentId)}>Cari pengganti</Button>
          ),
        };
      case 'approve':
        return {
          title: `Periksa jadwal ${step.nights.length} malam`,
          body: 'Rancangannya sudah jadi. Lihat nama-namanya di bawah, lalu sahkan supaya berlaku.',
          action: <Button onClick={onReview}>Lihat rancangan</Button>,
        };
      case 'create':
        return {
          title: step.lastPlanned ? 'Jadwal hampir habis' : 'Buat jadwal',
          body: step.lastPlanned
            ? `Jadwal hanya sampai ${formatWaDate(step.lastPlanned)}. Buat untuk minggu berikutnya.`
            : 'Belum ada jadwal. Pembagiannya otomatis, Anda tinggal memeriksa.',
          action: <Button onClick={onCreate}>Buat jadwal</Button>,
        };
      case 'add-admin':
        return step.waitingFor
          ? {
              title: `${step.waitingFor} belum pernah masuk`,
              body: 'Minta ia membuka tautannya. Kalau sudah lewat 1 jam, buatkan tautan baru.',
              action: <Button onClick={() => void navigate('/pengurus')}>Buka Pengurus</Button>,
            }
          : {
              title: 'Tambahkan admin kedua',
              body: 'Baru Anda yang bisa masuk sebagai admin. Kalau Anda lupa kata sandi atau pindah, tidak ada yang bisa membantu.',
              action: (
                <Button onClick={() => void navigate('/pengurus?tambah=1')}>Tambah admin</Button>
              ),
            };
      case 'write-message':
        return {
          title: 'Tulis teks pengumuman',
          body: isAdmin
            ? 'Dipakai setiap kali jadwal dibagikan ke grup WhatsApp.'
            : 'Teks pengumuman belum ada. Minta admin menuliskannya.',
          action: isAdmin && (
            <Button onClick={() => void navigate('/pengumuman')}>Tulis teks</Button>
          ),
        };
    }
  }

  return (
    <section aria-labelledby="tugas">
      <h2 id="tugas" className="flex items-center gap-2 text-lg font-extrabold">
        Yang perlu dikerjakan{' '}
        <span className="grid h-7 min-w-7 place-items-center rounded-full bg-kunyit px-2 text-sm tabular-nums">
          {steps.length}
        </span>
      </h2>
      <ol className="mt-2 divide-y divide-line rounded-2xl border-2 border-ink bg-paper">
        {steps.map((step, i) => {
          const { title, body, action } = render(step);
          return (
            <li key={i} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:px-5">
              <div>
                <h3 className="text-lg leading-snug font-bold">{title}</h3>
                <p className="mt-0.5 text-ink-soft">{body}</p>
              </div>
              {action}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
