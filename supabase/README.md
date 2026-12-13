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

## Aturan

1. Database baru dibangun dari 001–010, bukan dari migration tambalan.
2. FK kepemilikan selalu composite `(user_id, ...)`, bukan single-column.
3. Sumber finansial memakai `on delete restrict`; derived boleh cascade.
4. Jangan menyalin blok yang ditandai `DEPRECATED v3.3` di spec.
5. File 001–010 sudah dijalankan pada Postgres 17 (PGlite/WASM) dengan stub `auth.users`: migration bersih, fixture valid, 4 negative ownership test gagal sesuai harapan. Verifikasi di Supabase lokal tetap menunggu Docker.
6. Replay diuji untuk beli, jual, transfer, dividen saham, split 1:2/1:5, reverse 5:1 (T25/T29), agregasi pecahan lot nol lembar, cash compensation, split lalu jual, idempotensi recompute, dan snapshot harian idempoten.
7. RPC mutasi diuji untuk validasi input, idempotensi, oversell rollback, update/hapus yang ditolak replay, transfer dua kaki, harga manual, dan rebuild snapshot.
8. RPC baca diuji untuk dashboard (termasuk filter broker), portofolio, TWR + IHSG forward fill, perbandingan broker, realized P/L, validasi transaksi/transfer, rekonsiliasi, dan export JSON.
9. T44 diuji dengan role nyata `authenticated`: direct insert `transaksi`/`notifikasi`/`update posisi_lots` ditolak; `arus_dana` dan RPC definer berhasil. Role `anon` tidak bisa membaca tabel. User B tidak melihat data user A.
10. Seed kalender 2026 berisi 261 hari Senin–Jumat dengan `sumber='fallback_weekday'` dan `verified_at NULL`. Jangan mengklaimnya sebagai kalender resmi BEI. `benchmark_ihsg` sengaja tidak diisi angka palsu.

## Menjalankan nanti

```bash
supabase start
supabase db reset
```

Test PGlite sudah mencakup role `authenticated` dan `anon`. Untuk Supabase lokal, ulangi T44/T49 dengan role asli setelah Docker/Supabase CLI terpasang, lalu jalankan backup/restore drill (T51) sebelum UI.
