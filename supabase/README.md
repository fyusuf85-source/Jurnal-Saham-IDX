# Database migrations

Urutan dan isi mengikuti `docs/SPEC.md` v3.3 §18.13.2.

| File | Status | Isi |
|---|---|---|
| `001_extensions.sql` | selesai | `pgcrypto`, helper `updated_at` |
| `002_schema_core.sql` | selesai | profiles, saham, sekuritas, import_batches, rencana, transaksi, lots, alokasi jual, posisi_saham |
| `003_schema_support.sql` | selesai | arus_dana, dividen, aksi korporasi, kompensasi, realized, transfer, watchlist, snapshot, harga, kalender, notifikasi, audit |
| `004_constraints.sql` | selesai | candidate key + composite ownership FK |
| `005_helpers.sql` | selesai | helper fee/kas + trigger audit |
| `006_replay.sql` | selesai | `fn_replay_core`, `fn_recompute_user`, snapshot, trigger replay |
| `007_views.sql` | selesai | `v_cash_ledger`, `v_posisi_total`, `v_posisi_aktif`, `v_kas_broker` |
| `008_rpc_phase1.sql` | selesai | RPC mutasi, baca, validasi, rekonsiliasi, export JSON |
| `009_rls_grants.sql` | selesai | RLS semua tabel + grant/revoke eksplisit |
| `010_seed_master.sql` | selesai | 10 saham + kalender fallback 2026; benchmark sengaja kosong |
| `011_rpc_phase2.sql` | selesai | RPC split/reverse split, hapus aksi, input kompensasi + grant |
| `012_rpc_rencana_dividen.sql` | selesai | RPC rencana trading, evaluasi rencana, dividen, skor disiplin, win rate per alasan + grant |
| `013_rpc_impor.sql` | selesai | RPC impor batch transaksi (`rpc_impor_transaksi`) + batalkan batch (`rpc_impor_batalkan`) + grant |
| `014_rpc_reminder_notifikasi.sql` | selesai | `rpc_transaksi_simpan` 15 arg + `p_is_aturan`, `rpc_pelajaran_saat_jual`, `fn_reminder` internal, `rpc_reminder_cerdas`, grant kolom `notifikasi.dibaca` |
| `015_rpc_restore.sql` | selesai | `fn_restore_json(p_data, p_user)` + `fn_restore_snapshot_batch` (hanya `service_role`), audit trigger menghormati `app.restore`; dipakai `scripts/restore.mjs` |
| `016_rpc_pesan_error.sql` | selesai | `rpc_transaksi_hapus`, `rpc_transfer_simpan`, `rpc_transfer_hapus` dengan pesan error detail (`v_msg`), signature tetap |
| `017_cron_jobs.sql` | sudah diterapkan | Helper cron `fn_cron_reminder`, `fn_cron_snapshot`, `fn_cron_rekonsiliasi`, `fn_cron_bersih_log` (khusus `service_role`) + jadwal `pg_cron` idempoten (UTC; reminder, snapshot, rekonsiliasi, retensi log 90 hari) |
| `018_backup_service.sql` | sudah diterapkan | `fn_export_json_service(p_user)` untuk backup terjadwal `service_role` lewat `scripts/backup.mjs` |
| `019_service_role_grants.sql` | sudah diterapkan | Grant eksplisit `service_role` (schema/tabel/sequence/function + default privileges); anon/authenticated tidak berubah; terverifikasi akses tabel 200 di cloud |
| `020_rpc_impor_arus_dana.sql` | sudah diterapkan | `rpc_impor_arus_dana` — impor atomik arus kas (setoran/penarikan/biaya/bunga/koreksi) per broker, validasi baris, idempotency key, maks 500 baris; ACL hanya `authenticated` |
| `021_rpc_impor_arus_dana_dedup.sql` | sudah diterapkan | Perbaikan race condition idempotensi: `on conflict (user_id, idempotency_key) do nothing` lalu fallback ke batch yang sudah ada; rollback batch bila validasi/insert gagal |

Status cloud: `001`–`021` sudah terpasang di Supabase Cloud. `019` dan `020` terbukti memberi akses tabel
`service_role` (backup + health check sukses); jadwal `pg_cron` aktif (rekonsiliasi/retensi log
tercatat di `sync_log`). Lihat [`docs/DEPLOY.md`](../docs/DEPLOY.md) §1.

## Test SQL

```bash
npm run test:sql
```

`scripts/test-sql.mjs` menjalankan `supabase/tests/*.sql` di PGlite (tanpa Docker): membuat
database baru per file, memasang stub `auth.users`/`auth.uid()` + role `anon`, `authenticated`,
`service_role` (bypassrls, tanpa default grant seperti cloud), menerapkan seluruh migration
`001`–`021`, lalu menjalankan test di dalam transaksi yang di-rollback. Runner gagal (exit 1)
jika ada error SQL, tidak ada baris `test_hasil`, atau ada `ok=false`.

| File | Cakupan |
|---|---|
| `supabase/tests/001_fifo.sql` | T1–T4 FIFO, T5 split 1:5, T6–T7 dividen, T8 snapshot idempoten, T9 backdated/seq, T10 skor disiplin, T13 concurrency serial, T14 cash ledger, T15 TWR, T22 snapshot hari libur |
| `supabase/tests/002_transfer.sql` | T11 transfer dasar, T21 transfer FIFO, T26 transfer kurang, T27 hapus transfer setelah jual di tujuan |
| `supabase/tests/003_split.sql` | T12 reverse split, T19 split + backdated, T25 split pecahan 0,2 lembar |
| `supabase/tests/004_rls.sql` | T16 anon/user kedua/authenticated/direct-write ditolak/service_role bypass, T32 view anon |
| `supabase/tests/005_ops.sql` | T53 grant cron/export hanya service_role, T54 cron reminder/snapshot skip hari libur + catat `sync_log`, T55 rekonsiliasi semua profil, T56 retensi log 90 hari, T57 export service_role terisolasi per user + tolak `p_user` null, T58 grant eksplisit 019 (service_role bisa baca/tulis tabel, view, sequence; anon/authenticated tetap ditolak) |
| `supabase/tests/006_restore_roundtrip.sql` | T51 round-trip export → restore user kosong → snapshot batch → verifikasi posisi/kas/modal/snapshot/rekonsiliasi, T51b guard restore (null, tabel wajib hilang, versi salah, target terisi) |
| `src/test/opsScripts.test.ts` | 15 uji end-to-end `scripts/backup.mjs`, `check-health.mjs`, `restore.mjs` terhadap server PostgREST tiruan (sukses, retensi file, tolak key anon, alert webhook, heartbeat, gagal validasi, verifikasi gagal) |

> Catatan erratum: contoh T1/T3 di `docs/SPEC.md` v3.3 §11.2–11.3 mengalokasikan jual 3 lot
> sebagai 2 lot batch 1 + 1 lot batch 2 padahal batch 1 masih memiliki 5 lot. Implementasi FIFO
> sejati mengambil 3 lot dari batch 1; angka aktual (289.650 / 5.858.775 / avg 8.369,68 dan
> 229.560 / 5.898.835 / avg 8.426,91) diuji di `001_fifo.sql` dengan komentar erratum. T4 (8.262.375)
> dan test lain sesuai §11.

## Aturan

1. Database baru dibangun dari 001–021, bukan dari migration tambalan.
2. FK kepemilikan selalu composite `(user_id, ...)`, bukan single-column.
3. Sumber finansial memakai `on delete restrict`; derived boleh cascade.
4. Jangan menyalin blok yang ditandai `DEPRECATED v3.3` di spec.
5. File 001-021 sudah dijalankan pada Postgres 17 (PGlite/WASM) dengan stub `auth.users`: migration bersih, fixture valid, SQL test suite `supabase/tests/001`-`007` lulus 41/41 (termasuk `007_cash_import.sql` T59–T63 impor arus kas), 4 negative ownership test gagal sesuai harapan.
6. Replay diuji untuk beli, jual, transfer, dividen saham, split 1:2/1:5, reverse 5:1 (T25/T29), agregasi pecahan lot nol lembar, cash compensation, split lalu jual, idempotensi recompute, dan snapshot harian idempoten.
7. RPC mutasi diuji untuk validasi input, idempotensi, oversell rollback, update/hapus yang ditolak replay, transfer dua kaki, harga manual, dan rebuild snapshot.
8. RPC baca diuji untuk dashboard (termasuk filter broker), portofolio, TWR + IHSG forward fill, perbandingan broker, realized P/L, validasi transaksi/transfer, rekonsiliasi, dan export JSON.
9. T44 diuji dengan role nyata `authenticated`: direct insert `transaksi`/`notifikasi`/`update posisi_lots` ditolak; `arus_dana` dan RPC definer berhasil. Role `anon` tidak bisa membaca tabel. User B tidak melihat data user A.
10. Seed kalender 2026 berisi 261 hari Senin–Jumat dengan `sumber='fallback_weekday'` dan `verified_at NULL`. Jangan mengklaimnya sebagai kalender resmi BEI. `benchmark_ihsg` sengaja tidak diisi angka palsu.
11. Migration yang sudah diterapkan ke database jangan diedit; tambahkan migration baru yang additive (mis. `013_rpc_impor.sql`).
12. RPC rencana/dividen/skor diuji PGlite: rencana aktif unik per broker+saham+arah, evaluasi final, dividen tunai dari lembar ex-date, dividen saham modal 0, update/hapus memicu replay, idempotensi client request, dan skor dengan normalisasi bobot.
13. RPC impor diuji PGlite: impor sukses + fee default broker, urutan beli-sebelum-jual di tanggal sama, idempotensi `idempotency_key` (batch lama dikembalikan), error validasi hard all-or-nothing, oversell di-rollback, duplikat exact/external_id/dalam batch dilewati, batal batch menghapus transaksi + replay + idempoten, penolakan batal bila ada batch dependen, isolasi kepemilikan user B, serta grant hanya `authenticated`.
14. RPC reminder/notifikasi/pelajaran diuji PGlite (77 assertion): overload tunggal `rpc_transaksi_simpan` 15 arg + `p_is_aturan` (validasi catatan minimal 3 karakter, null saat update mempertahankan nilai lama), `rpc_pelajaran_saat_jual` invoker maks 3 terbaru + isolasi user, seluruh 7 trigger `fn_reminder` dengan prioritas/maks 3 per hari/dedupe/dismiss-aware, `rpc_reminder_cerdas` definer, `fn_reminder` tidak dapat dipanggil langsung oleh `authenticated`/`anon`, grant kolom `notifikasi.dibaca` (kolom lain ditolak), RLS `watchlist`/`reminder_dismissed`, serta flag `calendar_estimated` mengikuti verifikasi `hari_bursa`.
15. Restore/backup diuji PGlite dua database (sumber → export JSON → `fn_restore_json` + `fn_restore_snapshot_batch` target kosong), round-trip T51 otomatis di `006_restore_roundtrip.sql` (ekspor `service_role` → kosongkan sumber → restore user kosong → snapshot → verifikasi posisi/kas/modal/rekonsiliasi), dan `scripts/backup.mjs`/`check-health.mjs`/`restore.mjs` diuji end-to-end terhadap mock PostgREST di `opsScripts.test.ts`. Uji round-trip sebagai `service_role` nyata di Supabase Cloud (T51) sudah dilakukan manual setelah `015_rpc_restore.sql` diterapkan.
16. Perubahan pesan error detail `rpc_transaksi_hapus`, `rpc_transfer_simpan`, `rpc_transfer_hapus` diletakkan di `016_rpc_pesan_error.sql` agar `008_rpc_phase1.sql` yang sudah diterapkan ke cloud tidak diedit. `rpc_transaksi_simpan` sudah tercakup di `014_rpc_reminder_notifikasi.sql`.
17. Migration `017_cron_jobs.sql` hanya memberi execute helper cron ke `service_role`; blok jadwal `pg_cron` idempoten berdasarkan nama job dan dilewati dengan `NOTICE` bila ekstensi belum tersedia. Cron reminder/snapshot melewati akhir pekan dan `hari_bursa.is_trading_day=false`, serta mencatat `sync_log`.
18. Migration `018_backup_service.sql` menambah `fn_export_json_service(p_user)` (security definer, hanya `service_role`) dengan manifest sama seperti `rpc_export_json`; dipakai `scripts/backup.mjs`. `scripts/check-health.mjs` membaca `sync_log` (service-only) dan mendukung `ALERT_WEBHOOK_URL` / `UPTIMEROBOT_HEARTBEAT_URL`.
19. Migration `019_service_role_grants.sql` memberi grant eksplisit kepada `service_role` (`usage` schema, DML semua tabel/sequence, execute function, default privileges) karena project Supabase Cloud tidak mewariskan default privilege `service_role` (PostgREST menolak dengan `42501 permission denied for table ...`). Harness test tidak lagi memberi default grant `service_role` sehingga kondisi cloud tereproduksi; diuji T58 dan anon/authenticated tidak berubah.

## Menjalankan nanti

```bash
supabase start
supabase db reset
```

Test PGlite sudah mencakup role `authenticated` dan `anon`, helper cron/export service, serta round-trip backup/restore T51. Untuk Supabase lokal, ulangi T16/T44/T49 dengan role asli setelah Docker/Supabase CLI terpasang, lalu jalankan backup/restore drill (T51) dan health check terhadap PostgREST nyata.
