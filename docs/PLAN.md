# Rencana Kerja — Jurnal Saham IDX Personal Edition

**Versi target:** 3.3
**Status:** Fase 0 selesai; Fase 1 inti DB selesai di PGlite (001-010); Fase 2 (Laporan, Transfer, Split/Kompensasi, Rencana, Dividen, Skor Disiplin, arus dana manual, Impor CSV/Excel, Watchlist, Reminder Cerdas, Notifikasi) selesai di UI + RPC 011-014 (teruji PGlite); PWA offline + security headers + idle logout selesai; migration 001-021 sudah terpasang di Supabase Cloud (pg_cron aktif; rekonsiliasi/retensi log tercatat); backup + health check lokal hijau; Sentry scrub, health check, backup script, dan workflow health siap (uji PGlite 36/36 termasuk round-trip T51 dan T58, 15 uji e2e script ops via mock PostgREST, + unit test); Vercel sudah live tetapi env Supabase/Sentry belum terisi; aktivasi layanan menunggu akses akun pemilik (lihat `docs/DEPLOY.md`)
**Tanggal:** 17 Desember 2026

## 1. Ringkasan

Aplikasi jurnal trading pribadi, single-user, multi-broker, PWA. Fokus Fase 1: transaksi, FIFO, posisi, transfer, kas, dashboard, laporan, harga manual, snapshot, backup. Semua perhitungan finansial di PostgreSQL; frontend hanya menampilkan.

Rujukan kanonik: `docs/SPEC.md` v3.3, terutama §18.

## 2. Fase

### Fase 0 — Konsolidasi spesifikasi ✅

- [x] Audit v3.2, temuan P0/P1.
- [x] Reparasi encoding arsip.
- [x] §18 Amendemen Kanonik v3.3.
- [x] 5 ADR P0 di `docs/adr/`.
- [x] Rencana kerja dan changelog.
- [ ] Review akhir pengguna atas §18.

**Gate:** spesifikasi disetujui sebelum coding.

### Fase 1 — Inti lokal

**Prasyarat lingkungan (belum terpasang):**

- [ ] Docker Desktop.
- [ ] Supabase CLI.
- [ ] `psql` (atau gunakan `supabase db` sebagai ganti).
- [ ] Git repo + `.gitignore`.

**Langkah implementasi (urutan wajib):**

1. [x] Inisialisasi proyek: `supabase init`, struktur `supabase/migrations`, `src/`.
2. [x] Migration `001`–`004`: schema core/support + composite ownership (§18.2, §18.13.2). Smoke test PGlite PG17 lulus; verifikasi Supabase lokal menunggu Docker.
3. [x] Migration `005`–`007`: helper fee/kas, replay, view. Lulus PGlite: split/reverse split in-place, largest remainder, pecahan pending, cash compensation, snapshot idempoten.
4. [x] Migration `008`–`010`: RPC Phase 1, RLS/grant, seed master. Lulus PGlite; verifikasi Supabase lokal menunggu Docker.
5. [x] Test SQL: T44, T45, T46, T49, T50 lulus di PGlite (T44 dengan role `authenticated`/`anon`).
6. [x] Test SQL: T47, T48 (split/kompensasi) lulus di PGlite.
7. [x] RPC transaksi/transfer + T52 lulus di PGlite.
8. [x] Cash ledger, posisi, dashboard read-only, TWR/IHSG, perbandingan broker.
9. [x] Harga manual, snapshot, export JSON lulus; restore round-trip T51 otomatis di PGlite (`006_restore_roundtrip.sql`) + tervalidasi manual di cloud; script backup/health/restore diuji e2e via mock PostgREST (`opsScripts.test.ts`).
10. [x] UI: onboarding placeholder, broker/pengaturan, transaksi (RPC), portofolio (read), dana/ledger.
11. [x] UI laporan dasar (realized + perbandingan broker), transfer (RPC), split/reverse split + kompensasi (RPC 011).
12. [x] UI Rencana Trading + evaluasi, Dividen tunai/saham, kartu Skor Disiplin di Laporan (RPC 012).
13. [ ] Audit akhir: backup/restore drill, grant di Supabase lokal, tidak ada service key di client.

**Gate B (sebelum UI):** migration bersih + test replay/transfer/ownership lulus.
**Gate C (selesai Fase 1):** T1–T28, T34–T52 lulus; backup/restore terbukti.

### Fase 2 — Sedang berjalan

- [x] UI Laporan realized P/L + perbandingan broker.
- [x] UI Transfer saham + preview FIFO + hapus dengan peringatan replay.
- [x] UI Split/reverse split + preview dampak + input harga kompensasi.
- [x] Migration `011_rpc_phase2.sql`: `rpc_validasi_split`, `rpc_aksi_korporasi_simpan`, `rpc_aksi_korporasi_hapus`, `rpc_input_kompensasi`.
- [x] UI Rencana Trading: daftar aktif/selesai, form entry/target/stop, kalkulator R/R + lot maks, evaluasi final.
- [x] UI Dividen tunai/saham: ringkasan YTD, form, edit/hapus dengan replay.
- [x] Skor Disiplin di Laporan: skor, level, confidence, komponen bobot, saran.
- [x] Migration `012_rpc_rencana_dividen.sql`: `rpc_rencana_simpan`, `rpc_evaluasi_rencana`, `rpc_dividen_simpan`, `rpc_dividen_hapus`, `rpc_skor_disiplin`, `rpc_win_rate_per_alasan`.
- [x] Laporan win rate dan avg return per alasan jual.
- [x] Form transaksi: fee per transaksi, sumber beli, kategori/detail alasan, catatan, tautan ke rencana aktif, estimasi total setelah fee.
- [x] Form arus dana manual: setoran, penarikan, biaya, bunga, koreksi masuk/keluar + catatan.
- [x] Migration `013_rpc_impor.sql`: `rpc_impor_transaksi` (validasi semua baris, all-or-nothing saat error hard, lewati duplikat, idempotensi) dan `rpc_impor_batalkan` (hapus transaksi batch + replay + status `dibatalkan`) + grant.
- [x] UI Impor CSV/Excel: wizard upload/template → preset broker + mapping + preview → validasi lokal + ringkasan → hasil, batalkan batch, dan riwayat batch. Template CSV + sanitasi formula injection, maks 5 MB / 500 baris, Excel via SheetJS dinamis, PDF/paste belum.
- [x] Migration `014_rpc_reminder_notifikasi.sql`: `rpc_transaksi_simpan` 15 arg + `p_is_aturan`, `rpc_pelajaran_saat_jual`, `fn_reminder` internal (7 trigger, maks 3/hari, dedupe + dismiss-aware, flag `calendar_estimated`), `rpc_reminder_cerdas`, grant kolom `notifikasi.dibaca`.
- [x] UI Watchlist: daftar/tambah/ubah/hapus saham pantau + target beli + catatan + urutan, tombol “Buat rencana” dengan prefill kode & target ke form rencana.
- [x] UI Notifikasi in-app: bell + badge unread di header mobile/desktop, panel daftar notifikasi, tandai dibaca/semua, hapus; blok Reminder di Dashboard (maks 3, dismissable, peringatan kalender belum terverifikasi).
- [x] Form transaksi: checkbox “Jadikan aturan/pelajaran” (`p_is_aturan`, catatan min 3 karakter), penanda Aturan di daftar, dan panel pengingat `rpc_pelajaran_saat_jual` saat memilih tipe jual (tidak memblokir).
- [x] Migration `015_rpc_restore.sql`: `fn_restore_json(p_data, p_user)` + `fn_restore_snapshot_batch` (hanya `service_role`), audit trigger menghormati `app.restore`; dipakai `scripts/restore.mjs`.
- [x] Migration `016_rpc_pesan_error.sql`: pesan error detail `v_msg` untuk `rpc_transaksi_hapus`, `rpc_transfer_simpan`, `rpc_transfer_hapus` tanpa mengedit `008_rpc_phase1.sql` yang sudah diterapkan.
- [x] PWA offline shell + manifest/ikon + banner offline, header keamanan/CSP (`vercel.json`), logout otomatis idle ±30 menit; E2E Playwright mock Supabase + CI GitHub Actions.
- [x] Kode operasional online: migration `017_cron_jobs.sql` (helper cron + jadwal `pg_cron`), `018_backup_service.sql` (`fn_export_json_service`), `019_service_role_grants.sql` (grant eksplisit `service_role`), `scripts/backup.mjs`, `scripts/check-health.mjs`, integrasi Sentry dengan scrub PII/nominal (`src/lib/monitoring.ts`, `src/lib/sentryScrub.ts`), workflow `.github/workflows/health.yml`, test SQL `005_ops.sql` + `006_restore_roundtrip.sql` (T51/T51b) + unit `sentryScrub.test.ts`/`opsScripts.test.ts`, panduan `docs/DEPLOY.md`.
- [x] Migration `017`–`018` terpasang di Supabase Cloud (RPC cron/export merespons; jadwal `cron.job` perlu dicek di SQL Editor).
- [x] Terapkan `019_service_role_grants.sql` ke Supabase Cloud — terbukti: `service_role` bisa membaca `sync_log`/`profiles` (HTTP 200), backup & health check sukses.
- [ ] Lengkapi env production Vercel (deployment sudah live di `https://jurnal-saham-idx.vercel.app`, tetapi build belum memuat `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`/`VITE_SENTRY_DSN`) lalu redeploy + verifikasi login/header/PWA.
- [x] Backup mingguan terjadwal: `.env.backup` (gitignored), backup pertama + entri `sync_log` sukses, Task Scheduler `JurnalSahamBackup` (Minggu 09:00) teruji (`LastTaskResult=0`).
- [ ] Aktivasi Sentry project, UptimeRobot (HTTP + heartbeat), dan Secrets GitHub `health.yml`.

## 3. Keputusan yang mengikat

| Topik | Keputusan |
|---|---|
| Jalur tulis | Hybrid; RPC-only untuk event kompleks (ADR-001). |
| Cost basis | `modal_sisa` per lot; satu mesin replay (ADR-002). |
| Split | In-place, tanpa lot turunan (ADR-003). |
| Kompensasi | Input persisten, hasil di `realized_korporasi` (ADR-004). |
| Kepemilikan | Composite FK + restrict (ADR-005). |
| Satuan | Database/RPC `lembar`; UI boleh lot. |
| Backup | Sertakan master, harga, benchmark, kalender; derived rebuild. |

## 4. Risiko aktif

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Docker/Supabase CLI belum ada | Verifikasi Supabase lokal tertunda | Lanjut PGlite untuk SQL; pasang Docker sebelum uji RLS dengan role `authenticated`. |
| Godaan menghitung FIFO di frontend | Angka ganda/tidak konsisten | Gate B; UI hanya format. |
| Migration tambalan | Schema divergen | Migration yang sudah diterapkan jangan diedit; buat migration baru yang additive (mis. 012). |
| Replay mahal saat data besar | Dashboard lambat | Snapshot + index; ukur sebelum optimasi. |
| Test dijalankan sebagai `postgres` | Grant/RLS tidak teruji | Test dengan role `authenticated`/`anon`. |

## 5. Status saat ini

- Spesifikasi v3.3 lengkap dengan §18.
- ADR 001–005 tersedia.
- Git repo aktif; migration 001–010 selesai dan lulus suite PGlite. Migration 011 (split/kompensasi) dan 012 (rencana/dividen/skor) lulus uji PGlite dan sudah diterapkan ke Supabase Cloud. Migration 013 (impor/batal batch), 014 (reminder/notifikasi/pelajaran/aturan), 015 (restore), dan 016 (pesan error RPC) lulus uji PGlite serta sudah diterapkan dan divalidasi di cloud.
- RPC Phase 1 lengkap: mutasi transaksi/transfer, baca dashboard/portofolio/TWR/perbandingan/realized, validasi, rekonsiliasi, export JSON.
- RPC Phase 2: validasi split, simpan/hapus aksi korporasi, input kompensasi (realized + kas idempoten), rencana/evaluasi, dividen tunai/saham, skor disiplin, impor/batal batch, pelajaran saat jual, reminder cerdas lulus uji PGlite.
- RLS/grant diuji dengan role `authenticated` dan `anon` di PGlite; 4 negative ownership test tetap gagal sesuai harapan. Kolom `notifikasi` hanya `dibaca` yang boleh di-update user; `fn_reminder` internal tidak dapat dipanggil `authenticated`/`anon`.
- Seed 10 saham + kalender fallback 2026; benchmark IHSG belum diisi data resmi. Flag `calendar_estimated=true` muncul selama kalender belum terverifikasi resmi.
- Frontend scaffold aktif (Vite+React+TS+Tailwind). Halaman: Dashboard (aset, kartu ringkasan, posisi teratas/terbawah, blok Reminder, warning harga fallback), Transaksi (RPC + aturan/pelajaran + pengingat saat jual), Portofolio (read), Laporan + Skor Disiplin, Transfer, Aksi Korporasi, Rencana, Watchlist, Dividen, Dana, Impor CSV/Excel, Pengaturan (broker+backup JSON), Auth, Onboarding placeholder. Header mobile/desktop memiliki bell notifikasi + badge unread.
- Operasional siap pakai: `017_cron_jobs.sql` + `018_backup_service.sql` + `019_service_role_grants.sql` lulus uji PGlite (36/36 termasuk T51/T51b dan T53-T58); `019`, `020`, dan `021` sudah diterapkan di cloud, backup + health check lokal hijau; Sentry scrub teruji unit, `scripts/backup.mjs` + `scripts/check-health.mjs` + `scripts/restore.mjs` diuji end-to-end via mock PostgREST (15 test, `npm test`) dan lolos `node --check`, CI menjalankan `check:scripts`, unit/SQL/E2E. Langkah eksekusi akun eksternal ada di `docs/DEPLOY.md`.
- Langkah berikutnya: pemilik menjalankan `docs/DEPLOY.md` (lengkapi env Vercel + redeploy, Sentry DSN, Secrets GitHub + UptimeRobot). Jangan menghitung finansial di TypeScript.
