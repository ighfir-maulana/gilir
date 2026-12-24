<img src="apps/web/public/favicon.svg" width="72" height="72" alt="">

# Gilir

Pembagian piket yang adil untuk pondok pesantren.

[English](README.md) | [Panduan pemasangan](docs/operations/runbook.md) | [Semua dokumen](docs/README.md) | [Catatan perubahan](CHANGELOG.md)

![Beranda berisi tiga shift jaga malam ini dan malam-malam berikutnya](docs/images/home-desktop.jpg)

Di pondok, santri berbagi tugas: menjaga asrama pada malam hari dan membersihkannya. Pengurus harus mengingat giliran siapa berikutnya, menghindari orang yang sama mendapat tugas yang sama, lalu mengetik ulang pengumuman untuk grup WhatsApp. Ini memakan waktu, dan mudah menjadi tidak adil.

Gilir memilih yang paling lama belum kebagian dan menyiapkan pengumumannya. Aplikasi ini dibuat untuk pengurus yang bukan orang IT, dan nyaman dipakai di ponsel.

## Piket yang dibagi

Dua sie memakai satu aplikasi dan satu daftar santri. Jadwal masing-masing tidak terlihat oleh sie lain.

| Sie | Piket | Cara memilih orang |
|---|---|---|
| Ketertiban dan keamanan | Jaga malam: tiga shift, dua orang per shift | Yang paling lama belum jaga, shiftnya diputar. Tidak pernah dua malam beruntun |
| Kebersihan | Kuras kamar mandi: satu orang per tempat, tiap minggu | Yang paling lama belum menguras, menghindari dua tempat terakhirnya |
| Kebersihan | Bersih-bersih mingguan: semua ikut, dibagi ke area | Menghindari delapan area terakhir tiap orang |
| Kebersihan | Tandon dan rosok: saat diperlukan | Tiap piket punya antrean sendiri |

![Bersih-bersih mingguan yang dibagi ke sembilan area](docs/images/cleaning-desktop.jpg)

## Fitur

- **Diperiksa dulu, baru disahkan.** Jadwal dimulai sebagai rancangan yang bisa diubah.
- **Ganti orang dengan cepat** tanpa membatalkan jadwal. Kalau ada yang berhalangan, Beranda menunjukkan langkah berikutnya.
- **Batasan per orang.** Tandai piket yang tidak diikuti seseorang, atau area yang tidak boleh diberikan kepadanya. Alasannya tidak disimpan.
- **Pengumuman WhatsApp** dari teks yang bisa diubah admin.
- **Piket yang lalu dan koreksi**, supaya giliran tetap benar.
- **Catatan perubahan** yang hanya bisa dilihat admin sie itu.
- **Pergantian admin** lewat tautan sekali pakai, tanpa bantuan orang teknis.

| Bagikan jadwal malam ini | Lihat giliran semua santri | Tukar dua orang |
|---|---|---|
| <img src="docs/images/share-mobile.jpg" width="260" alt="Dialog berisi pengumuman WhatsApp yang siap disalin"> | <img src="docs/images/students-mobile.jpg" width="260" alt="Daftar santri dengan giliran berikutnya"> | <img src="docs/images/swap-mobile.jpg" width="260" alt="Dialog untuk menukar dua orang antar-area"> |

Semua nama dan tempat di gambar adalah fiktif.

## Memakai di pondok Anda

Setiap pondok menjalankan salinannya sendiri dengan database sendiri. Pemasangannya membutuhkan orang yang terbiasa dengan hal teknis; pemakaian sehari-harinya tidak.

- [Runbook](docs/operations/runbook.md): memasang, mencadangkan, dan memperbarui aplikasi
- [Panduan serah terima admin](docs/operations/panduan-serah-terima.md)
- [Mencoba di komputer sendiri](README.md#getting-started) (bahasa Inggris)

## Privasi

Hanya pengurus yang bisa masuk; santri tidak punya akun. Yang disimpan hanya nama panggilan, nama lengkap bila diisi, masa berhalangan, dan riwayat piket. Jenis penyakit tidak pernah dicatat, dan riwayat piket dihapus setelah 24 bulan.

Laporkan masalah keamanan secara tertutup, lihat [SECURITY.md](SECURITY.md).

## Bertanya dan ikut membantu

Pertanyaan, laporan, dan usulan boleh ditulis dalam bahasa Indonesia. Lihat [SUPPORT.md](SUPPORT.md) dan [CONTRIBUTING.md](CONTRIBUTING.md).

## Lisensi

[MIT](LICENSE)
