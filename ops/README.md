# Operasional

Workflow di folder ini **tidak berjalan** dari repositori ini. Salin ke `.github/workflows/` di repositori **privat**.

| Berkas | Fungsi |
|---|---|
| `workflows/backup.yml` | Backup database harian, dienkripsi dengan [age](https://age-encryption.org) |
| `workflows/keepalive.yml` | Mencegah proyek Supabase gratis dijeda saat tidak dipakai |

**Mengapa terpisah?** Artifact GitHub Actions di repositori publik bisa diunduh siapa pun yang masuk ke GitHub. Isinya terenkripsi, tetapi data pribadi tetap tidak boleh diedarkan. `backup.yml` juga menolak berjalan di repositori publik.

Secrets yang diperlukan dan cara memulihkan backup: lihat [runbook](../docs/operations/runbook.md).
