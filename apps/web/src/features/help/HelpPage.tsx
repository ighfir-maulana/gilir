import { PageTitle } from '@/components/ui';
import { useSignedIn } from '@/features/auth/AuthProvider';

import type { StaffSection } from '@/services/api';
import { SECTION_LABEL } from '@/lib/sections';

/** Tanpa `only` = berlaku untuk semua sie. */
const TOPICS: readonly { q: string; steps: readonly string[]; only?: StaffSection }[] = [
  {
    only: 'security',
    q: 'Membuat jadwal untuk seminggu',
    steps: [
      'Buka Beranda, lalu tekan "Buat jadwal" dan "Buat jadwal" sekali lagi.',
      'Periksa nama-nama di kotak rancangan.',
      'Tekan "Sahkan 7 malam dan bagikan", lalu kirim ringkasannya ke grup.',
    ],
  },
  {
    only: 'security',
    q: 'Mengumumkan jaga malam ini',
    steps: [
      'Buka Beranda, lalu tekan "Bagikan ke WhatsApp".',
      'Di ponsel tekan "Kirim ke WhatsApp" dan pilih grupnya. Di komputer tekan "Salin teks", lalu tempel di grup.',
    ],
  },
  {
    only: 'security',
    q: 'Ada yang berhalangan mendadak',
    steps: [
      'Di Beranda, tekan "Ganti santri", lalu "Ganti" di samping namanya.',
      'Pilih pengganti. Yang paling atas adalah yang paling lama tidak jaga.',
      'Tekan "Bagikan ke WhatsApp" lagi supaya grup tahu perubahannya.',
    ],
  },
  {
    only: 'security',
    q: 'Santri izin beberapa hari',
    steps: [
      'Buka Santri, lalu tekan namanya.',
      'Pilih Izin, Cuti, atau Sakit, isi tanggalnya, lalu tekan "Simpan".',
      'Kalau ia sudah terjadwal, Beranda akan meminta Anda mencari pengganti.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Membuat jadwal kuras kamar mandi',
    steps: [
      'Buka Beranda, tekan "Buat jadwal", lalu "Buat jadwal" sekali lagi. Empat minggu dibagi sekaligus.',
      'Periksa nama-nama di kotak rancangan.',
      'Tekan "Sahkan 4 minggu dan bagikan", lalu kirim ke grup.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Ada yang berhalangan menguras',
    steps: [
      'Di Beranda, tekan "Ganti santri", lalu "Ganti" di samping namanya.',
      'Pilih yang paling atas. Kalau tertulis "Tukar giliran", keduanya bertukar tanggal, jadi yang berhalangan mengganti di giliran berikutnya.',
      'Tekan "Bagikan ke WhatsApp" lagi supaya grup tahu perubahannya.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Membuat jadwal bersih-bersih mingguan',
    steps: [
      'Di Beranda, pilih tab bersih-bersih di bagian atas, lalu tekan "Buat jadwal".',
      'Hilangkan centang area yang tidak dibersihkan minggu ini, lalu tekan "Buat jadwal".',
      'Periksa susunannya, sahkan, lalu bagikan ke grup.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Ada yang berhalangan ikut bersih-bersih',
    steps: [
      'Catat izin atau sakitnya di menu Santri.',
      'Buka Beranda, tekan "Lihat perubahannya", lalu "Simpan penyesuaian".',
      'Untuk menukar orang, tekan "Ubah susunan", lalu tekan namanya.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Membuat piket tandon atau rosok',
    steps: [
      'Di Beranda, pilih tab Tandon atau Rosok, lalu tekan tombol "Buat".',
      'Isi tanggal dan jumlah orangnya. Untuk tandon, isi juga tempatnya. Orangnya dipilih otomatis dari yang paling lama belum kebagian.',
      'Periksa, sahkan, lalu bagikan. Kalau ada yang berhalangan, tekan "Ganti santri", lalu tekan namanya.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Ada yang tidak ikut piket tertentu, atau tidak boleh di area tertentu (admin)',
    steps: [
      'Buka Santri, tekan namanya, lalu "Atur piket dan area".',
      'Centang piket yang tidak ia ikuti, misalnya karena menjadi pengawas, atau area yang tidak boleh diberikan kepadanya.',
      'Kalau jadwalnya sudah telanjur dibuat, buka Beranda. Penyesuaiannya sudah disiapkan.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Menambah, mengubah, atau menghapus area bersih-bersih (admin)',
    steps: [
      'Buka Atur, lalu pilih tab bersih-bersih.',
      'Tekan "Tambah area", atau "Ubah" di samping namanya. Tombol "Hapus area" ada di dalamnya.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Mencatat piket yang tidak ada di aplikasi (admin)',
    steps: [
      'Per orang: buka Santri, tekan namanya, lalu "Catat piket yang lalu". Di tempat yang sama, catatan itu bisa diubah atau dihapus.',
      'Satu kelompok sekaligus: buka Riwayat, pilih jenis piketnya, lalu "Catat yang lalu".',
      'Catat sebelum membuat jadwal pertama, supaya yang baru piket tidak langsung kebagian lagi.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Mengubah tempat, hari, atau teks WhatsApp (admin)',
    steps: [
      'Buka Atur, lalu ubah bagian yang perlu. Hari dan tempat baru berlaku untuk jadwal yang dibuat setelahnya.',
    ],
  },
  {
    only: 'cleaning',
    q: 'Santri izin beberapa hari',
    steps: [
      'Buka Santri, lalu tekan namanya.',
      'Pilih Izin, Cuti, atau Sakit, isi tanggalnya, lalu tekan "Simpan".',
      'Catatan ini juga berlaku untuk jadwal sie ketertiban dan keamanan.',
    ],
  },
  {
    only: 'security',
    q: 'Santri baru datang atau keluar',
    steps: [
      'Santri baru: buka Santri, tekan "Tambah santri", lalu tulis namanya.',
      'Santri keluar: tekan namanya, lalu "Sudah keluar dari pondok".',
    ],
  },
  {
    only: 'security',
    q: 'Memperbaiki catatan jaga yang lalu (admin)',
    steps: [
      'Jaga sebelum aplikasi dipakai: buka Santri, tekan namanya, lalu "Catat jaga yang lalu".',
      'Yang jaga ternyata orang lain: buka Riwayat, tekan "Koreksi" di malam itu, lalu "Ganti".',
      'Setiap perbaikan tersimpan di Catatan perubahan, lengkap dengan alasannya.',
    ],
  },
  {
    q: 'Ganti admin',
    steps: [
      'Admin lama: buka Pengurus, tekan "Tambah pengurus", lalu kirim tautannya ke admin baru.',
      'Admin baru: buka tautan itu dan buat kata sandi sendiri.',
      'Admin baru: buka Pengurus, tekan nama admin lama, lalu "Akhiri tugas".',
    ],
  },
  {
    q: 'Lupa kata sandi',
    steps: [
      'Minta admin lain membuka Pengurus, menekan nama Anda, lalu "Buat tautan masuk".',
      'Buka tautan yang ia kirim dan buat kata sandi baru.',
    ],
  },
];

export function HelpPage() {
  const { session, isAdmin, section } = useSignedIn();
  return (
    <div className="max-w-2xl">
      <PageTitle>Bantuan</PageTitle>
      <div className="border-t border-line">
        {TOPICS.filter((t) => !t.only || t.only === section).map((t) => (
          <details key={t.q} className="border-b border-line">
            <summary className="min-h-14 content-center text-lg font-bold">{t.q}</summary>
            <ol className="list-decimal space-y-2 pb-5 pl-6">
              {t.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </details>
        ))}
      </div>
      <section aria-labelledby="istilah" className="mt-8">
        <h2 id="istilah" className="text-lg font-bold">
          Arti istilah
        </h2>
        <dl className="mt-2 space-y-2">
          <div>
            <dt className="font-semibold">Rancangan</dt>
            <dd className="text-ink-soft">Jadwal yang masih bisa dihapus dan belum berlaku.</dd>
          </div>
          <div>
            <dt className="font-semibold">Sah</dt>
            <dd className="text-ink-soft">
              Jadwal yang berlaku dan dihitung sebagai giliran santri.
            </dd>
          </div>
        </dl>
      </section>
      <p className="mt-8 text-ink-soft">
        Anda masuk sebagai {isAdmin ? 'admin' : 'operator'} sie {SECTION_LABEL[section]} dengan
        email {session.user.email}.
      </p>
    </div>
  );
}
