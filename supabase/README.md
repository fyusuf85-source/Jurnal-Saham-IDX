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
| `013_rpc_impor.sql` | selesai (menunggu diterapkan ke Supabase Cloud) | RPC impor batch transaksi (`rpc_impor_transaksi`) + batalkan batch (`rpc_impor_batalkan`) + grant; `001`–`012` sudah diterapkan ke cloud |
| `014_rpc_reminder_notifikasi.sql` | selesai (menunggu diterapkan ke Supabase Cloud) | `rpc_transaksi_simpan` 15 arg + `p_is_aturan`, `rpc_pelajaran_saat_jual`, `fn_reminder` internal, `rpc_reminder_cerdas`, grant kolom `notifikasi.dibaca` |
| `015_rpc_restore.sql` | selesai (menunggu diterapkan ke Supabase Cloud) | `fn_restore_json(p_data, p_user)` + `fn_restore_snapshot_batch` (hanya `service_role`), audit trigger menghormati `app.restore`; dipakai `scripts/restore.mjs` |
| `016_rpc_pesan_error.sql` | selesai (menunggu diterapkan ke Supabase Cloud) | `rpc_transaksi_hapus`, `rpc_transfer_simpan`, `rpc_transfer_hapus` dengan pesan error detail (`v_msg`), signature tetap |

Status cloud: `001`–`012` sudah diterapkan; `013`–`016` menunggu dijalankan manual lewat Supabase SQL Editor.

## Test SQL

```bash
npm run test:sql
```

`scripts/test-sql.mjs` menjalankan `supabase/tests/*.sql` di PGlite (tanpa Docker): membuat
database baru per file, memasang stub `auth.users`/`auth.uid()` + role `anon`, `authenticated`,
`service_role` (bypassrls + default grant), menerapkan seluruh migration `001`–`016`, lalu
menjalankan test di dalam transaksi yang di-rollback. Runner gagal (exit 1) jika ada error SQL,
tidak ada baris `test_hasil`, atau ada `ok=false`.

| File | Cakupan |
|---|---|
| `supabase/tests/001_fifo.sql` | T1–T4 FIFO, T5 split 1:5, T6–T7 dividen, T8 snapshot idempoten, T9 backdated/seq, T10 skor disiplin, T13 concurrency serial, T14 cash ledger, T15 TWR, T22 snapshot hari libur |
| `supabase/tests/002_transfer.sql` | T11 transfer dasar, T21 transfer FIFO, T26 transfer kurang, T27 hapus transfer setelah jual di tujuan |
| `supabase/tests/003_split.sql` | T12 reverse split, T19 split + backdated, T25 split pecahan 0,2 lembar |
| `supabase/tests/004_rls.sql` | T16 anon/user kedua/authenticated/direct-write ditolak/service_role bypass, T32 view anon |

> Catatan erratum: contoh T1/T3 di `docs/SPEC.md` v3.3 §11.2–11.3 mengalokasikan jual 3 lot
> sebagai 2 lot batch 1 + 1 lot batch 2 padahal batch 1 masih memiliki 5 lot. Implementasi FIFO
> sejati mengambil 3 lot dari batch 1; angka aktual (289.650 / 5.858.775 / avg 8.369,68 dan
> 229.560 / 5.898.835 / avg 8.426,91) diuji di `001_fifo.sql` dengan komentar erratum. T4 (8.262.375)
> dan test lain sesuai §11.

## Aturan

1. Database baru dibangun dari 001–016, bukan dari migration tambalan.
2. FK kepemilikan selalu composite `(user_id, ...)`, bukan single-column.
3. Sumber finansial memakai `on delete restrict`; derived boleh cascade.
4. Jangan menyalin blok yang ditandai `DEPRECATED v3.3` di spec.
5. File 001–016 sudah dijalankan pada Postgres 17 (PGlite/WASM) dengan stub `auth.users`: migration bersih, fixture valid, SQL test suite `supabase/tests/001`–`004` lulus 28/28, 4 negative ownership test gagal sesuai harapan. Verifikasi di Supabase lokal tetap menunggu Docker.
6. Replay diuji untuk beli, jual, transfer, dividen saham, split 1:2/1:5, reverse 5:1 (T25/T29), agregasi pecahan lot nol lembar, cash compensation, split lalu jual, idempotensi recompute, dan snapshot harian idempoten.
7. RPC mutasi diuji untuk validasi input, idempotensi, oversell rollback, update/hapus yang ditolak replay, transfer dua kaki, harga manual, dan rebuild snapshot.
8. RPC baca diuji untuk dashboard (termasuk filter broker), portofolio, TWR + IHSG forward fill, perbandingan broker, realized P/L, validasi transaksi/transfer, rekonsiliasi, dan export JSON.
9. T44 diuji dengan role nyata `authenticated`: direct insert `transaksi`/`notifikasi`/`update posisi_lots` ditolak; `arus_dana` dan RPC definer berhasil. Role `anon` tidak bisa membaca tabel. User B tidak melihat data user A.
10. Seed kalender 2026 berisi 261 hari Senin–Jumat dengan `sumber='fallback_weekday'` dan `verified_at NULL`. Jangan mengklaimnya sebagai kalender resmi BEI. `benchmark_ihsg` sengaja tidak diisi angka palsu.
11. Migration yang sudah diterapkan ke database jangan diedit; tambahkan migration baru yang additive (mis. `013_rpc_impor.sql`).
12. RPC rencana/dividen/skor diuji PGlite: rencana aktif unik per broker+saham+arah, evaluasi final, dividen tunai dari lembar ex-date, dividen saham modal 0, update/hapus memicu replay, idempotensi client request, dan skor dengan normalisasi bobot.
13. RPC impor diuji PGlite: impor sukses + fee default broker, urutan beli-sebelum-jual di tanggal sama, idempotensi `idempotency_key` (batch lama dikembalikan), error validasi hard all-or-nothing, oversell di-rollback, duplikat exact/external_id/dalam batch dilewati, batal batch menghapus transaksi + replay + idempoten, penolakan batal bila ada batch dependen, isolasi kepemilikan user B, serta grant hanya `authenticated`.
14. RPC reminder/notifikasi/pelajaran diuji PGlite (77 assertion): overload tunggal `rpc_transaksi_simpan` 15 arg + `p_is_aturan` (validasi catatan minimal 3 karakter, null saat update mempertahankan nilai lama), `rpc_pelajaran_saat_jual` invoker maks 3 terbaru + isolasi user, seluruh 7 trigger `fn_reminder` dengan prioritas/maks 3 per hari/dedupe/dismiss-aware, `rpc_reminder_cerdas` definer, `fn_reminder` tidak dapat dipanggil langsung oleh `authenticated`/`anon`, grant kolom `notifikasi.dibaca` (kolom lain ditolak), RLS `watchlist`/`reminder_dismissed`, serta flag `calendar_estimated` mengikuti verifikasi `hari_bursa`.
15. Restore/backup diuji PGlite dua database (sumber → export JSON → `fn_restore_json` + `fn_restore_snapshot_batch` target kosong) dan `scripts/restore.mjs` lolos `node --check`. Uji round-trip sebagai `service_role` nyata di Supabase Cloud (T51) dilakukan manual setelah `015_rpc_restore.sql` diterapkan.
16. Perubahan pesan error detail `rpc_transaksi_hapus`, `rpc_transfer_simpan`, `rpc_transfer_hapus` diletakkan di `016_rpc_pesan_error.sql` agar `008_rpc_phase1.sql` yang sudah diterapkan ke cloud tidak diedit. `rpc_transaksi_simpan` sudah tercakup di `014_rpc_reminder_notifikasi.sql`.

## Menjalankan nanti

```bash
supabase start
supabase db reset
```

Test PGlite sudah mencakup role `authenticated` dan `anon`. Untuk Supabase lokal, ulangi T44/T49 dengan role asli setelah Docker/Supabase CLI terpasang, lalu jalankan backup/restore drill (T51) sebelum UI.
