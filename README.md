# Jurnal Saham IDX — Personal Edition

Jurnal trading saham Indonesia (IDX) untuk satu pengguna. Multi-broker, PWA, dibangun dengan React + TypeScript + Vite + Supabase.

**Status:** Fase 1 (inti) dan Fase 2 (Laporan, Transfer, Split/Kompensasi, Rencana, Dividen, Skor Disiplin, Impor CSV/Excel, Watchlist, Reminder Cerdas, Notifikasi) sudah diimplementasikan. Auth/onboarding, PWA/offline shell + header keamanan, logout otomatis idle, integrasi monitoring Sentry (scrub PII/nominal), health check `sync_log`, dan script backup terjadwal juga sudah ada. Database memakai Supabase Cloud; migration `001`-`021` sudah terpasang di cloud (termasuk `020_rpc_impor_arus_dana.sql`, `021_rpc_impor_arus_dana_dedup.sql`, cron & grant `service_role`), backup mingguan + health check sudah terverifikasi; deployment Vercel sudah live dengan env Supabase terisi (URL + anon key). Lihat [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Dokumen

| File | Isi |
|---|---|
| [`docs/SPEC.md`](docs/SPEC.md) | Spesifikasi kanonik v3.3 — satu sumber kebenaran |
| [`docs/PLAN.md`](docs/PLAN.md) | Rencana kerja, urutan implementasi, gate |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Deploy Vercel, cron `pg_cron`, Sentry, UptimeRobot, health check, backup terjadwal |
| [`docs/RESTORE.md`](docs/RESTORE.md) | Panduan backup, restore (`scripts/restore.mjs`), dan nonaktifkan signup publik |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | Riwayat perubahan v3.3 |
| [`docs/adr/`](docs/adr/) | 5 ADR keputusan P0 |
| [`docs/archive/`](docs/archive/) | Spesifikasi v3.2 asli dan hasil reparasi |

## Prinsip inti

- **Satu pengguna**, tanpa registrasi publik, tanpa monetisasi.
- **Semua perhitungan finansial di PostgreSQL**; frontend hanya menampilkan dan memformat.
- **Hybrid write path**: data sederhana direct-write dengan RLS; event kompleks hanya lewat RPC `security definer`.
- **Satu mesin replay FIFO** dengan cutoff, baik untuk posisi terkini maupun snapshot historis.
- **Kepemilikan tidak bisa dipalsukan**: composite FK `(user_id, ...)` sejak migration awal.
- **Uang sebagai `NUMERIC`**, bukan float.
- **Tanpa `service_role` di client**; service key hanya untuk script lokal/Edge Function.

## Fitur

- **Fase 1:** Auth email/password + magic link (tanpa register publik), onboarding 3 langkah (nama, sekuritas + fee, modal awal → impor), broker/sekuritas, transaksi beli/jual, FIFO, posisi, transfer antar broker, kas, dashboard, laporan, harga manual, snapshot, backup/restore.
- **Fase 2:** Laporan realized P/L + Skor Disiplin + win rate per alasan, Transfer saham, Split/reverse split + kompensasi pecahan, Rencana Trading + evaluasi, Dividen tunai/saham, pencatatan arus dana manual, Impor transaksi CSV/Excel (template, preset broker, validasi, batalkan batch), Watchlist + tombol “Buat rencana”, Reminder Cerdas (7 trigger, maks 3/hari, dismiss-aware) + blok reminder di Dashboard, Notifikasi in-app (bell + badge unread), penanda transaksi aturan/pelajaran (`p_is_aturan`), serta pengingat catatan lama saat menjual (`rpc_pelajaran_saat_jual`).
- **PWA & keamanan:** service worker hanya cache app shell + aset statis same-origin (response API/data finansial tidak pernah di-cache), manifest + ikon, banner offline, header keamanan/CSP di `vercel.json`, logout otomatis setelah idle ±30 menit.
- **Backup:** export JSON lengkap + CSV per tabel (sanitasi formula injection), tanggal backup terakhir, panduan restore di aplikasi dan [`docs/RESTORE.md`](docs/RESTORE.md), restore CLI `scripts/restore.mjs`, serta backup service `fn_export_json_service` + `scripts/backup.mjs` untuk jadwal mingguan.
- **Operasional online:** cron `pg_cron` (`017_cron_jobs.sql`) untuk reminder in-app, snapshot harian, rekonsiliasi, retensi log; Sentry dengan `beforeSend`/`beforeBreadcrumb` yang menyamarkan email/token/nominal; health check `sync_log` + webhook alert + heartbeat; workflow GitHub Actions `health.yml`; panduan lengkap di [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Prasyarat

- Node.js 22+ dan npm.
- Proyek Supabase (Cloud atau lokal via Docker + Supabase CLI).
- Git.

## Mulai

```bash
npm install
# isi .env.local:
# VITE_SUPABASE_URL=...
# VITE_SUPABASE_ANON_KEY=...   (jangan pernah memakai service_role di client)
# opsional VITE_SENTRY_DSN=...
# project baru: jalankan migration 001-021 berurutan di Supabase SQL Editor
# project cloud yang sudah berjalan: pastikan 021 + pg_cron aktif (lihat docs/DEPLOY.md)
npm run dev
```

> Aplikasi single-user. Nonaktifkan **Allow new users to sign up** di Supabase Dashboard
> (langkah lengkap di [`docs/RESTORE.md`](docs/RESTORE.md) §1.1)), lalu buat satu user auth lewat
> Dashboard. Jangan membagikan anon key + URL secara publik.

## Testing & kualitas

```bash
npm run lint          # ESLint (TypeScript, React hooks, refresh)
npm run typecheck     # tsc --noEmit
npm run check:scripts # cek sintaks scripts backup/health/restore
npm test              # unit test Vitest + uji e2e script ops (backup/health/restore vs mock PostgREST)
npm run test:sql      # SQL test suite 41 test (T1–T32, T51/T51b, T53–T63) di PGlite (tanpa Docker/cloud)
npm run build         # typecheck + production build
npm run test:e2e      # Playwright E2E dengan mock Supabase (tanpa cloud)
```

- `npm run test:sql` menjalankan `scripts/test-sql.mjs`: membuat database PGlite baru, menerapkan
  seluruh migration `001`–`021` dengan stub `auth`, lalu menjalankan `supabase/tests/001_fifo.sql`–
  `005_ops.sql`–`007_cash_import.sql` di dalam transaksi yang di-rollback. Exit code 1 jika ada error SQL atau test gagal.
- `npm run test:e2e` memakai Playwright terhadap Vite dev server (`npm run dev`) dengan backend Supabase tiruan
  (stateful, lewat `page.route`), sehingga tidak membutuhkan kredensial cloud. Alur: login →
  onboarding → transaksi → transfer → dashboard → laporan, logout/login, dan route guard.
- CI (`.github/workflows/ci.yml`) menjalankan lint, typecheck, cek sintaks script, build, unit test,
  SQL test, dan E2E.
- Uji manual cloud (impor, watchlist, reminder/notifikasi, restore round-trip) sudah divalidasi setelah
  migration `013`–`016` diterapkan ke Supabase Cloud.
- Operasional online (Vercel + env, `pg_cron`, Sentry, UptimeRobot, health check, backup
  mingguan) dijelaskan langkah demi langkah di [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Backup & restore

- Unduh backup JSON dan CSV di **Pengaturan → Backup & Export**; panduan langkah demi langkah ada di
  **Pengaturan → Panduan Restore** dan [`docs/RESTORE.md`](docs/RESTORE.md).
- Restore ke project kosong memakai `scripts/restore.mjs` (memanggil `fn_restore_json` sebagai
  `service_role` dari komputer sendiri). Script memvalidasi backup, me-remap `user_id`, merebuild
  derived + snapshot, dan memverifikasi jumlah baris, posisi, modal, realized, dan kas.
- Backup terjadwal memakai `scripts/backup.mjs` (`fn_export_json_service`, migration `018`) dan
  dapat dijadwalkan mingguan; lihat [`docs/DEPLOY.md`](docs/DEPLOY.md) §5.
- Monitoring: `scripts/check-health.mjs` memeriksa `sync_log` dan mengirim alert webhook/heartbeat;
  Sentry frontend aktif hanya bila `VITE_SENTRY_DSN` diisi dan membersihkan PII/nominal sebelum kirim.
- **Jangan** menaruh `SUPABASE_SERVICE_ROLE_KEY` di `.env.local` yang terpakai frontend atau
  meng-commit-nya ke repo. Repo GitHub publik: jangan pernah mengunggah backup atau rahasia.

## Aturan kontribusi

1. Baca `docs/SPEC.md` §18 sebelum mengubah schema atau RPC.
2. Jangan menulis langsung ke tabel RPC-only atau derived.
3. Jangan menghitung FIFO/fee/kas di TypeScript.
4. Setiap perubahan schema disertai migration baru (jangan edit migration yang sudah diterapkan), RLS/grant, dan test SQL.
5. Jangan menyalin blok yang ditandai `DEPRECATED v3.3`.

## Lisensi

Pribadi — tidak untuk distribusi komersial.
