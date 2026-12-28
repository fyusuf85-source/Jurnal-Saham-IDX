# Panduan Deploy & Operasi Online

Jurnal Saham IDX — Personal Edition (spesifikasi v3.3 §9.3, §11.9, §12, Prompt 15).
Dokumen ini melengkapi [`docs/RESTORE.md`](RESTORE.md) untuk tahap online: Supabase Cloud,
Vercel, cron, monitoring (Sentry + UptimeRobot + `sync_log`), dan backup terjadwal.

> **Repo GitHub ini publik.** Jangan pernah meng-commit `.env*`, service key, atau file backup.
> Folder `backups/` sudah diabaikan Git. Jangan mengunggah backup JSON ke artifact/rilis repo publik.
> Semua rahasia hanya disimpan di komputer sendiri atau GitHub Actions Secrets (bukan di kode).

---

## 0. Ringkasan status saat ini

| Komponen | Status di repo | Yang perlu dilakukan pemilik akun |
|---|---|---|
| Migration `001`–`018` | Sudah terpasang di Supabase Cloud | Verifikasi `cron.job` di SQL Editor |
| Migration `019_service_role_grants.sql` | Sudah diterapkan (akses `service_role` 200) | — |
| Frontend + PWA + header keamanan | Live di Vercel; header lengkap, env Supabase belum terisi | Isi env Production (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) lalu redeploy |
| Sentry (scrub PII/nominal) | Siap (`src/lib/monitoring.ts`, `src/lib/sentryScrub.ts`) | Buat project Sentry, isi `VITE_SENTRY_DSN`, redeploy |
| Cron reminder/snapshot/rekonsiliasi/retensi | Migration `017` terpasang; jadwal `pg_cron` perlu diverifikasi | Jalankan query `cron.job`; aktifkan `pg_cron` + ulangi `017` bila kosong |
| Backup terjadwal | Backup + `sync_log` sukses; task mingguan `JurnalSahamBackup` aktif (Minggu 09:00) | Pantau file & retensi berkala |
| Health check + alert | Health check lokal hijau; workflow aktif tetapi belum pernah jalan (Secrets belum diisi) | Isi Secrets GitHub / webhook / UptimeRobot |

Pengisian env Vercel, Secrets GitHub, dan layanan monitoring membutuhkan akses akun pemilik;
langkah di bawah ini adalah prosedur lengkapnya.

Pengujian lokal tanpa cloud: `npm test` sudah menjalankan uji end-to-end `backup.mjs`,
`check-health.mjs`, dan `restore.mjs` terhadap server PostgREST tiruan (`src/test/opsScripts.test.ts`),
termasuk retensi file, penolakan anon/publishable key, alert webhook, heartbeat, dan validasi
backup. `npm run test:sql` menjalankan round-trip backup/restore T51 di PGlite.

---

## 1. Supabase Cloud

### 1.1 Terapkan migration `019` (dan pastikan `017`–`018` + `pg_cron`)

Jangan mengubah migration `001`–`021` yang sudah terpasang. Project cloud saat ini sudah memuat
`001`–`021`; langkah di bawah dipakai untuk project baru atau bila salah satu grant belum ada.

1. Buka **Supabase Dashboard → Database → Extensions**, aktifkan **`pg_cron`** (jika belum).
   Ekstensi ini gratis dan tersedia di paket Free.
2. Buka **SQL Editor**, jalankan isi `supabase/migrations/019_service_role_grants.sql`
   (idempoten). Tanpa ini `service_role` ditolak `42501 permission denied for table ...` saat
   backup/health check mengakses `sync_log`/`profiles`.
3. Jika project belum pernah menjalankan `017`/`018` (mis. project baru): jalankan
   `017_cron_jobs.sql` lalu `018_backup_service.sql`; project baru kosong menjalankan `001`–`021`
   berurutan. Jika `017` sudah terpasang tetapi jadwal belum muncul (mis. `pg_cron` baru
   diaktifkan belakangan), jalankan ulang `017` (aman/idempoten).

Verifikasi di SQL Editor:

```sql
-- 4 jadwal aktif (semua schedule memakai UTC; WIB = UTC+7)
select jobid, jobname, schedule, active from cron.job order by jobid;

-- Hak eksekusi hanya service_role
select
  has_function_privilege('authenticated', 'public.fn_cron_snapshot()', 'execute') as auth_cron,
  has_function_privilege('service_role', 'public.fn_cron_snapshot()', 'execute') as service_cron,
  has_function_privilege('authenticated', 'public.fn_export_json_service(uuid)', 'execute') as auth_export;

-- Grant 019: service_role bisa baca/tulis tabel, anon/authenticated tetap ditolak
select
  has_table_privilege('service_role', 'public.sync_log', 'select') as service_sync_select,
  has_table_privilege('service_role', 'public.sync_log', 'insert') as service_sync_insert,
  has_table_privilege('anon', 'public.sync_log', 'select') as anon_sync_select;

-- Uji manual (opsional; mengisi sync_log)
select public.fn_cron_snapshot();
select public.fn_cron_reminder();
select public.fn_cron_rekonsiliasi();
select * from public.sync_log order by id desc limit 5;

-- Ganti UUID dengan user auth Anda
select public.fn_export_json_service('00000000-0000-0000-0000-000000000000')->>'schema_version';
```

Jadwal yang terpasang:

| Job | Cron (UTC) | Waktu WIB | Aksi |
|---|---|---|---|
| `jurnal-saham-reminder-15m` | `*/15 2-9 * * 1-5` | 09:00–16:45, Sen–Jum | `fn_cron_reminder` → notifikasi in-app |
| `jurnal-saham-snapshot-harian` | `15 11 * * 1-5` | 18:15, Sen–Jum | `fn_snapshot_user` per profil |
| `jurnal-saham-rekonsiliasi-harian` | `0 19 * * *` | 02:00 | `fn_cron_rekonsiliasi` |
| `jurnal-saham-bersih-log` | `0 20 * * *` | 03:00 | hapus log > 90 hari |

Semua job mencatat `sync_log` (`jenis`: `reminder`, `snapshot_harian`, `rekonsiliasi`,
`bersih_log`). Cron melewati akhir pekan dan tanggal `hari_bursa.is_trading_day = false`.

> Catatan paket Free Supabase: project bisa di-pause setelah 1 minggu tanpa aktivitas. Cron rutin
> membantu menjaga aktif, tetapi bukan jaminan; pertimbangkan Supabase Pro bila data penting.

### 1.2 Auth & keamanan akun

1. **Authentication → Sign In / Providers → Email**: matikan **Allow new users to sign up**.
2. **Authentication → Users**: pastikan hanya ada satu user pemilik akun.
3. **Authentication → URL Configuration**:
   - **Site URL**: `https://<domain-produksi-vercel>`
   - **Redirect URLs**: tambahkan `https://<domain-produksi-vercel>/**` dan
     `http://localhost:5173/**` untuk lokal. Jika memakai preview Vercel dan magic link,
     tambahkan juga URL preview yang dipakai (atau login dengan password).
4. Opsional: **Authentication → Emails → SMTP Settings** pakai SMTP sendiri agar email reset/
   magic link lebih andal. Tidak ada Edge Function yang wajib dibuat untuk fitur saat ini.
5. Aktifkan 2FA di Supabase, GitHub, Vercel, dan email utama.

---

## 2. Vercel (frontend)

### 2.1 Deploy

**Cara A — integrasi Git (disarankan):**

1. Vercel Dashboard → **Add New → Project** → import repo GitHub.
2. Framework preset: **Vite**; Install Command `npm ci`; Build Command `npm run build`;
   Output Directory `dist`.
3. Isi Environment Variables untuk Production (dan Preview bila perlu):

   | Variable | Nilai |
   |---|---|
   | `VITE_SUPABASE_URL` | URL project Supabase (`https://<ref>.supabase.co`) |
   | `VITE_SUPABASE_ANON_KEY` | anon/publishable key Supabase |
   | `VITE_SENTRY_DSN` | DSN project Sentry (opsional; kosongkan untuk menonaktifkan) |
   | `VITE_SENTRY_ENVIRONMENT` | `production` |

   **Jangan pernah** menambahkan `SUPABASE_SERVICE_ROLE_KEY` di Vercel/frontend.
4. Deploy. Vercel otomatis memberi HTTPS/SSL; custom domain opsional.

**Cara B — Vercel CLI** (butuh `vercel login` interaktif):

```bash
npx vercel login
npx vercel link
npx vercel env add VITE_SUPABASE_URL production
npx vercel env add VITE_SUPABASE_ANON_KEY production
npx vercel env add VITE_SENTRY_DSN production
npx vercel env add VITE_SENTRY_ENVIRONMENT production
npx vercel --prod
```

### 2.2 Verifikasi header & PWA

`vercel.json` sudah mengatur CSP (mengizinkan Supabase, Sentry, Vercel Analytics), HSTS,
`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`,
`Cache-Control: no-cache` untuk `/sw.js`, dan rewrite SPA ke `/index.html`.

```bash
curl -I https://<domain-produksi>
```

Pastikan respons memuat `content-security-policy`, `strict-transport-security`, dan
`x-frame-options`. Di browser HP/desktop, buka DevTools → Application → Service Workers:
service worker aktif; Network saat memakai aplikasi: response API Supabase ber-cache `no-store`
(tidak pernah di-cache SW). Uji mode offline: app shell tampil, data finansial tidak di-cache.

---

## 3. Sentry (monitoring error frontend)

1. Buat akun/project Sentry (free tier) dengan platform **Browser → React**.
2. Salin **DSN** project, lalu isi `VITE_SENTRY_DSN` di Vercel (Production) dan redeploy.
   Opsional set `VITE_SENTRY_ENVIRONMENT=production`.
3. Di Sentry **Project Settings → Security & Privacy / Data Controls**, matikan pengiriman
   default PII sebagai lapisan tambahan.
4. Kode sudah mengonfigurasi:
   - `dataCollection` SDK v11 mematikan `userInfo`, cookies, header HTTP, body HTTP, query URL,
     dan data query database;
   - `beforeSend`/`beforeBreadcrumb` (`src/lib/sentryScrub.ts`) menghapus `user`, body/query/cookie
     request, serta menyamarkan email, token/JWT, nominal/rupiah, saldo, modal, harga, fee, dan
     catatan/alasan;
   - `tracesSampleRate` dan replay dimatikan (0) untuk personal;
   - `ErrorBoundary` menampilkan fallback Bahasa Indonesia dan mengirim error render ke Sentry.
5. Tanpa `VITE_SENTRY_DSN`, SDK tidak diinisialisasi (lokal/CI/E2E tetap bersih).
6. Verifikasi unit: `npx vitest run src/test/sentryScrub.test.ts`.

---

## 4. Cron, monitoring, dan alert

### 4.1 Health check `sync_log`

`scripts/check-health.mjs` membaca `sync_log` (butuh service role, hanya di komputer/CI):

```bash
SUPABASE_URL="https://<ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
node scripts/check-health.mjs
```

Yang diperiksa:

- entri `sync_log` berstatus `gagal`/`sebagian` dalam 24 jam terakhir (`--hours`);
- snapshot sukses terakhir dalam 96 jam (`--max-snapshot-hours`, 0 = nonaktif);
- reminder sukses terakhir dalam 96 jam (`--max-reminder-hours`, 0 = nonaktif);
- backup sukses terakhir (`jenis=backup`) dalam 8 hari (`--max-backup-days`, 0 = nonaktif).

Exit code `1` bila ada masalah. Opsional:
- `ALERT_WEBHOOK_URL` — POST JSON `{ "text": ..., "content": ... }` (cocok untuk Slack/Discord
  incoming webhook atau webhook generik) saat bermasalah;
- `UPTIMEROBOT_HEARTBEAT_URL` — di-GET saat sehat (heartbeat monitor UptimeRobot).

### 4.2 Workflow GitHub Actions `health.yml`

`.github/workflows/health.yml` berjalan harian 08:00 WIB (dan bisa dijalankan manual).
Isi **GitHub repo → Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Wajib | Fungsi |
|---|---|---|
| `SUPABASE_URL` | ya | URL project Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ya | baca `sync_log` (service-only) |
| `ALERT_WEBHOOK_URL` | tidak | alert saat health check gagal |
| `UPTIMEROBOT_HEARTBEAT_URL` | tidak | heartbeat saat sehat |

Jika `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` belum diisi, workflow berjalan dan hanya
mengeluarkan warning (tidak merah). Workflow ini **tidak** membuat artifact/backup dan hanya
dipicu jadwal/manual. Karena repo publik, jangan pernah menambahkan workflow yang mengunggah
file backup ke artifact repo.

Jalankan sekali secara manual setelah migration `019` diterapkan dan backup pertama tercatat di `sync_log`.

### 4.3 UptimeRobot

1. Buat monitor **HTTP(s)**: URL `https://<domain-produksi>/`, interval 5 menit, keyword
   `Jurnal Saham IDX` (ada di `<title>` app shell).
2. Buat monitor **Heartbeat** untuk health check (interval sesuai jadwal health, mis. 1 hari
   dengan grace ≥ 2 jam), salin URL-nya ke `UPTIMEROBOT_HEARTBEAT_URL` (secret GitHub dan/atau
   `.env.backup` lokal).
3. Hubungkan alert contact ke email Anda.
4. Uji: matikan sementara? Cukup jalankan `node scripts/check-health.mjs` dan pastikan heartbeat
   menerima ping; atau kirim error dummy ke webhook untuk memastikan alert masuk.

---

## 5. Backup terjadwal

### 5.1 Siapkan backup lokal

> Prasyarat: migration `019_service_role_grants.sql` sudah diterapkan agar script dapat mencatat
> `sync_log`. Tanpa itu file backup tetap tersimpan, tetapi muncul peringatan
> `permission denied for table sync_log`.

1. Salin UUID user dari **Supabase Dashboard → Authentication → Users**.
2. Buat file `.env.backup` di root proyek (sudah diabaikan `.gitignore` lewat pola `.env.*`;
   **jangan pernah di-commit**):

   ```dotenv
   SUPABASE_URL=https://<ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   BACKUP_USER_ID=<uuid-user>
   BACKUP_DIR=D:\Backup\JurnalSaham
   BACKUP_KEEP=12
   ALERT_WEBHOOK_URL=
   ```

3. Uji sekali (Node 22+ mendukung `--env-file`):

   ```powershell
   node --env-file=.env.backup scripts/backup.mjs
   ```

   Hasil: `jurnal-saham-backup-YYYY-MM-DD.json` di folder `BACKUP_DIR`, ringkasan jumlah baris
   di layar, retensi `BACKUP_KEEP` file terbaru, dan entri `sync_log` (`jenis=backup`) tercatat.
   Script memanggil `fn_export_json_service` (migration `018`) sebagai `service_role` dan menolak
   anon/publishable key. File sementara memakai mode 0600; nama file tanggal yang sama ditimpa.

4. Jadwalkan mingguan, misalnya Windows **Task Scheduler** (Minggu 09:00):
   - Program: `C:\Program Files\nodejs\node.exe`
   - Arguments: `--env-file="D:\JURNAL SAHAM\.env.backup" "D:\JURNAL SAHAM\scripts\backup.mjs"`
   - Start in: `D:\JURNAL SAHAM`
   - Jika memakai `npm run backup`, pastikan variabel lingkungan sudah tersedia.

   Linux/macOS cron contoh:

   ```cron
   0 9 * * 0 cd /path/jurnal-saham && node --env-file=.env.backup scripts/backup.mjs >> backup.log 2>&1
   ```

5. Simpan salinan di **dua tempat** (folder lokal + cloud pribadi). Jika cloud tersebut bisa
   diakses publik, enkripsi dulu (mis. ZIP berpassword). Jangan unggah ke repo publik/artifact.
6. Lakukan uji restore berkala ke project kosong sesuai [`docs/RESTORE.md`](RESTORE.md).

### 5.2 Urutan aktivasi yang disarankan

1. Terapkan migration `019` (dan `017`–`018` bila belum), aktifkan `pg_cron`; tunggu/picu satu siklus cron atau uji
   manual `select public.fn_cron_snapshot();`.
2. Deploy Vercel + env Supabase/Sentry; login dari HP dan desktop.
3. Jalankan `scripts/backup.mjs` sekali; pastikan file dan `sync_log` `backup` sukses.
4. Isi Secrets GitHub dan aktifkan `health.yml`; uji manual workflow.
5. Pasang UptimeRobot HTTP + heartbeat; uji webhook alert.
6. Setelah 3 hari kerja, cek `sync_log`:
   ```sql
   select jenis, status, count(*), max(created_at)
   from public.sync_log
   where created_at > now() - interval '4 days'
   group by 1, 2 order by 1, 2;
   ```
   Pastikan reminder/snapshot/rekonsiliasi sukses dan snapshot konsisten.

---

## 6. Checklist rilis online

- [x] Migration `001`–`021` terpasang; `019` grant `service_role` terverifikasi; `pg_cron` aktif (rekonsiliasi & retensi log tercatat, reminder/snapshot diuji manual).
- [x] Verifikasi 4 job tampil di `cron.job` lewat SQL Editor (terverifikasi 4 job aktif).
- [x] `sync_log` menunjukkan reminder/snapshot/rekonsiliasi sukses 3 hari berturut-turut (terverifikasi via query `sync_log`).
- [ ] Vercel production aktif dengan HTTPS; env hanya URL + anon key (+ Sentry DSN).
- [ ] Header CSP/HSTS/X-Frame/X-Content-Type/Referrer/Permissions terverifikasi.
- [ ] Signup publik dimatikan; hanya satu user; Redirect URL benar.
- [ ] Login email/password + magic link berfungsi; logout idle ±30 menit berfungsi.
- [ ] Ekspor JSON dari Pengaturan berhasil; `scripts/backup.mjs` berhasil + terjadwal.
- [ ] Restore drill ke project kosong lulus dan `rpc_rekonsiliasi` tanpa temuan error.
- [ ] Sentry menerima error tanpa email/nominal (cek event di dashboard) dan fallback error tampil.
- [ ] UptimeRobot HTTP + heartbeat aktif; webhook alert teruji.
- [ ] Health workflow GitHub Actions lulus; Secrets tidak terlihat di log.
- [ ] `npm ci`, `npm run lint`, `npm run typecheck`, `npm run check:scripts`,
      `npm run build`, `npm test`, `npm run test:sql`, `npm run test:e2e` lulus di CI.
- [ ] Lighthouse mobile > 90 dan axe tidak ada critical (uji manual DevTools).
- [ ] 2FA aktif di Supabase, GitHub, Vercel, dan email utama.

---

## 7. Troubleshooting

| Gejala | Penyebab / solusi |
|---|---|
| `permission denied for table sync_log` / `profiles` (`42501`) saat backup/health check | Migration `019_service_role_grants.sql` belum diterapkan; jalankan di SQL Editor. |
| Situs Vercel menampilkan “Supabase belum terhubung” | Env `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` belum diisi di Vercel Production; isi lalu redeploy. |
| `fn_export_json_service gagal ... could not find` | Migration `018` belum diterapkan. |
| 017 selesai tapi `cron.job` kosong | `pg_cron` belum aktif; aktifkan di Dashboard → Extensions lalu jalankan ulang `017`. |
| Health check: `belum ada catatan sukses` | Belum ada siklus cron/backup; jalankan manual atau tunggu jadwal. Sementara longgarkan batas: `--max-backup-days 0` dan `--max-snapshot-hours 0`. |
| Health check gagal setelah libur panjang | Naikkan `--max-snapshot-hours`/`--max-reminder-hours` (mis. 168) atau set 0 bila ingin hanya memantau kegagalan. |
| Magic link redirect ke localhost | Tambahkan domain produksi ke Auth → URL Configuration → Site URL/Redirect URLs. |
| Sentry tidak menerima event | Pastikan `VITE_SENTRY_DSN` terisi saat build (redeploy setelah menambah env) dan CSP mengizinkan `*.sentry.io`. |
| Backup sangat besar / banyak | Kurangi `BACKUP_KEEP`, kompres/enkripsi file lama; data finansial tetap di database. |
| Service key bocor | Segera rotasi di Supabase Dashboard → Project Settings → API, perbarui secret lokal/GitHub, dan audit log akses. |
