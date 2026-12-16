# Panduan Backup, Restore & Keamanan Akun

Jurnal Saham IDX — Personal Edition (spesifikasi v3.3 §8.5–8.6, §18.11).

Dokumen ini menjelaskan cara:

1. menonaktifkan pendaftaran publik di Supabase (aplikasi ini akun pribadi),
2. membuat backup JSON dan CSV per tabel,
3. memulihkan backup JSON ke project Supabase kosong lewat `scripts/restore.mjs`,
4. memverifikasi hasil restore, dan
5. menjaga rahasia (service key, token, email) tetap aman.

Backup terjadwal memakai `scripts/backup.mjs` (`fn_export_json_service`, migration `018`);
panduan menjadwalkan + monitoring online ada di [`docs/DEPLOY.md`](DEPLOY.md).

Versi ringkas panduan ini juga tersedia di aplikasi: **Pengaturan → Panduan Restore**.

---

## 1. Keamanan backup & akun

- `service_role` key **hanya** dipakai di komputer sendiri lewat environment variable
  (`SUPABASE_SERVICE_ROLE_KEY`). Jangan pernah menaruhnya di frontend, repo, screenshot, atau log.
  Client aplikasi hanya memakai `VITE_SUPABASE_ANON_KEY`.
- File backup JSON **tidak memuat** password hash, token, data auth (`auth.users`), atau service key.
  Jangan menambahkan data tersebut secara manual.
- Simpan backup di cloud pribadi **dan** lokal. Jika disimpan di cloud publik, bungkus sebagai ZIP
  terenkripsi password. Jangan mengirim backup lewat chat/email tanpa enkripsi.
- Jangan mencatat email, token, atau service key ke log/issue. Script restore hanya mencetak
  ringkasan jumlah baris dan nama tabel.
- Backup yang belum pernah diuji belum bisa disebut backup. Lakukan uji restore minimal sekali (T51)
  sebelum mengandalkan backup.
- Aktifkan 2FA pada akun Supabase, GitHub, dan email utama. Jangan membagikan anon key + URL project
  secara publik.

### 1.1 Nonaktifkan signup publik di Supabase Dashboard

UI aplikasi tidak menyediakan pendaftaran publik, tetapi endpoint signup Supabase tetap perlu
dimatikan agar tidak ada yang bisa membuat akun lewat API.

1. Buka Supabase Dashboard project → **Authentication** → **Sign In / Providers** (atau **Providers**).
2. Pada bagian **Email** / **User Signups**, matikan **Allow new users to sign up**.
3. Simpan perubahan. Verifikasi dengan mencoba signup dari luar (misalnya lewat `curl` ke
   `/auth/v1/signup` dengan anon key): harus ditolak.
4. Buat satu user lewat **Authentication → Users → Add user** dengan email sendiri dan password kuat.
   Login aplikasi mendukung email + password dan magic link. Jika lupa password, gunakan magic link
   atau reset dari Dashboard.
5. Pastikan **Site URL** dan **Redirect URLs** di **Authentication → URL Configuration** hanya berisi
   domain aplikasi Anda (mis. `https://<project>.vercel.app` dan `http://localhost:5173` untuk lokal).

> Jangan membuat baris `profiles` dari client. Trigger `fn_handle_new_user` membuat profil awal
> otomatis saat user auth dibuat; onboarding melengkapi nama, broker, dan fee.

---

## 2. Backup rutin

### 2.1 Export JSON (lengkap, untuk restore penuh)

1. Login ke aplikasi → **Pengaturan → Backup & Export** → **Unduh JSON**.
2. File yang diunduh bernama `jurnal-saham-backup-YYYY-MM-DD.json`.
3. Tanggal backup terakhir disimpan di perangkat (localStorage) dan ditampilkan di halaman
   Pengaturan. Ini hanya pengingat lokal, bukan pengganti kebiasaan menyimpan file.
4. Isi backup: data sumber milik user (`profiles`, `sekuritas`, `import_batches`, `rencana_trading`,
   `transaksi`, `arus_dana`, `dividen`, `aksi_korporasi`, `aksi_korporasi_kompensasi`,
   `transfer_saham`, `watchlist`, `harga_manual`, `notifikasi`, `reminder_dismissed`, `log_perubahan`)
   dan master yang diperlukan (`saham`, `harga_harian`, `benchmark_ihsg`, `hari_bursa`).
   Tabel turunan (`posisi_lots`, alokasi, `posisi_saham`, `snapshot_portofolio`, dll.) tidak
   disertakan karena dibangun ulang dari replay saat restore. Tabel diagnostik service-only
   (`sync_log`) tidak disertakan pada export aplikasi (opsional saat restore bila ada di backup lain).

### 2.1.1 Backup terjadwal `scripts/backup.mjs`

Untuk backup otomatis/mingguan (mis. Task Scheduler Windows atau cron), gunakan:

```powershell
node --env-file=.env.backup scripts/backup.mjs
```

Script memanggil `fn_export_json_service` (migration `018`) sebagai `service_role`, menulis
`jurnal-saham-backup-YYYY-MM-DD.json` ke `BACKUP_DIR`, menyimpan `BACKUP_KEEP` file terbaru,
mencatat ringkasan ke `sync_log` (butuh grant `service_role` dari migration `019`), dan menolak anon/publishable key. Jangan pernah menaruh
`.env.backup` atau folder `backups/` di repo/GitHub publik. Detail di [`DEPLOY.md`](DEPLOY.md) §5.

### 2.2 Export CSV per tabel (pelengkap)

Di **Pengaturan → Backup**, pilih tabel lalu klik **Unduh CSV**. File memakai pemisah koma, BOM
UTF-8, dan sel yang diawali karakter formula (`=`, `+`, `-`, `@`) diberi prefix apostrof agar tidak
dieksekusi spreadsheet (sanitasi formula injection). CSV adalah arsip pembaca/pelengkap; restore
penuh tetap memakai JSON.

### 2.3 Frekuensi yang disarankan

| Jenis | Frekuensi |
|---|---|
| Export JSON | Mingguan dan sebelum setiap migrasi besar / perubahan schema |
| Backup terjadwal `scripts/backup.mjs` | Mingguan (otomatis, lihat `DEPLOY.md` §5) |
| Export CSV per tabel | Bulanan |
| Backup database tambahan (`pg_dump` / backup Supabase) | Sesuai paket yang dipakai |
| Uji restore ke project kosong (T51) | Minimal sekali, lalu ulangi berkala |

Simpan salinan di dua tempat (cloud pribadi + lokal). Catat tanggal backup terakhir.

---

## 3. Restore ke project Supabase baru

Restore penuh dilakukan lewat `scripts/restore.mjs`, yang memanggil RPC `fn_restore_json` (hanya
`service_role`), lalu membangun ulang derived dan snapshot historis.

> `fn_restore_json` hanya untuk **project kosong**. Jika tabel sumber sudah berisi data, restore
> akan ditolak. Jangan menjalankan restore ke project yang sedang dipakai.

### 3.1 Prasyarat

- Backup JSON terbaru yang valid (`schema_version: "3.3"`).
- Project Supabase baru (kosong) untuk tujuan restore.
- Semua migration `supabase/migrations/001_extensions.sql` sampai
  `019_service_role_grants.sql` sudah diterapkan **berurutan** di SQL Editor (atau lewat Supabase CLI
  jika tersedia). Folder migration adalah sumber kebenaran; jangan melewati salah satu file.
  (Jika `pg_cron` belum tersedia, `017_cron_jobs.sql` tetap berhasil dan hanya melewati blok
  jadwal dengan `NOTICE`; aktifkan `pg_cron` lalu jalankan ulang sesuai `DEPLOY.md`.)
- Satu user auth dibuat di project baru (email sebaiknya sama). Salin **UUID** user dari
  Authentication → Users.
- Node.js 22+ dan dependensi proyek sudah terpasang (`npm install`).

### 3.2 Langkah restore

1. **Amankan data lama.** Jika project lama masih bisa diakses, unduh backup JSON terbaru lewat
   Pengaturan → Backup. Simpan file `jurnal-saham-backup-YYYY-MM-DD.json` di tempat aman.
2. **Siapkan project baru.** Buat project Supabase, lalu jalankan seluruh migration `001`–`019`
   secara berurutan.
3. **Buat user auth.** Authentication → Users → Add user. Profil awal dibuat oleh trigger; jangan
   membuat profil dari client.
4. **Jalankan script dari komputer sendiri** (bash/macOS/Linux):

   ```bash
   SUPABASE_URL="https://PROJECT-BARU.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="ISI_SERVICE_ROLE_KEY" \
   node scripts/restore.mjs jurnal-saham-backup-YYYY-MM-DD.json \
     --user UUID-USER-BARU
   ```

   PowerShell (Windows):

   ```powershell
   $env:SUPABASE_URL = "https://PROJECT-BARU.supabase.co"
   $env:SUPABASE_SERVICE_ROLE_KEY = "ISI_SERVICE_ROLE_KEY"
   node scripts/restore.mjs jurnal-saham-backup-YYYY-MM-DD.json --user UUID-USER-BARU
   ```

   Variabel lingkungan `VITE_SUPABASE_URL` dan `RESTORE_USER_ID` juga diterima. Opsi `--yes`
   melewati konfirmasi interaktif; tanpa `--yes`, ketik `PULIHKAN` untuk melanjutkan. Script menolak
   service key yang bukan role `service_role`.

5. **Tunggu verifikasi otomatis.** Script akan:
   - memanggil `fn_restore_json(p_data, p_user)` yang me-remap semua `user_id` ke user baru,
     mempertahankan `id`/`seq`/`created_at`, melewati trigger replay/audit selama import, lalu
     menjalankan replay derived;
   - memanggil `fn_restore_snapshot_batch` berulang (batch maks 365 hari) sampai snapshot historis
     selesai dibangun;
   - memeriksa:
     - jumlah baris setiap tabel user sama dengan backup;
     - tidak ada baris lintas user;
     - `sum(modal_sisa)` = `total_modal_beli` dan jumlah lembar lot = `lembar` posisi saham;
     - realized jual + realized korporasi = realized posisi;
     - menampilkan saldo kas (`v_cash_ledger`) dan jumlah baris snapshot untuk pembanding manual.
6. **Verifikasi di aplikasi.** Arahkan `.env.local` (atau environment deploy) ke project baru:
   `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` dari project baru, lalu deploy ulang / restart
   dev server. Login dengan user yang sama, buka **Laporan** untuk menjalankan `rpc_rekonsiliasi`,
   lalu bandingkan posisi, saldo kas, dan realized P/L dengan catatan sebelum restore.

### 3.3 Uji restore (T51 / T20)

Untuk membuktikan backup benar-benar dapat dipulihkan, lakukan drill berkala:

1. Backup JSON dari database berisi data uji representatif (beli, jual, transfer, dividen, split,
   arus dana).
2. Restore ke project kosong (atau database PGlite terpisah untuk uji lokal) dengan langkah §3.2.
3. Bandingkan jumlah transaksi, posisi (lembar, modal, avg cost), saldo kas, dan realized P/L
   sebelum dan sesudah restore — harus identik.

### 3.4 Jika restore gagal

- **"fn_restore_json menolak data" / project tidak kosong**: pastikan project tujuan benar-benar
  kosong (hanya migration + satu user auth, belum ada data transaksi/profil yang diisi manual).
- **`fn_restore_json` belum ada**: migration `015_rpc_restore.sql` belum diterapkan.
- **Service key ditolak**: gunakan service role key (bukan anon/publishable key) dari project
  tujuan, dan jangan menempelkannya di file yang ikut ter-commit.
- **Verifikasi gagal**: script keluar dengan kode 1 dan mencetak bagian yang gagal. Jangan lanjut
  memakai project tujuan sebelum selisih dijelaskan; ulangi dari project kosong baru bila perlu.

---

## 4. Catatan implementasi

- `scripts/restore.mjs` membaca `SUPABASE_URL`/`VITE_SUPABASE_URL` dan
  `SUPABASE_SERVICE_ROLE_KEY`, memvalidasi struktur backup sebelum menulis apa pun, dan memakai
  Supabase JS client dengan `persistSession: false` (token tidak disimpan di disk).
- `scripts/backup.mjs` memakai `fn_export_json_service(p_user)` (migration `018`) dengan
  `persistSession: false`; hanya tersedia untuk `service_role` dan menolak key anon/publishable.
  Tanpa `--user`/`BACKUP_USER_ID`, script hanya otomatis memilih user bila project tepat punya satu profil.
- `fn_restore_json` dan `fn_restore_snapshot_batch` hanya dapat dieksekusi `service_role`
  (`revoke ... from public, anon, authenticated`), tidak pernah dari browser.
- Restore memakai satu transaksi di database: jika ada error, seluruh perubahan di-rollback.
- Setelah restore, jalankan `rpc_rekonsiliasi` dari halaman Laporan untuk memastikan tidak ada
  temuan (selisih lot/modal/kas/realized).
