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
| `008_rpc_phase1.sql` | belum | RPC Fase 1 |
| `009_rls_grants.sql` | belum | RLS + grant/revoke |
| `010_seed_master.sql` | belum | seed saham/kalender/benchmark |

## Aturan

1. Database baru dibangun dari 001–010, bukan dari migration tambalan.
2. FK kepemilikan selalu composite `(user_id, ...)`, bukan single-column.
3. Sumber finansial memakai `on delete restrict`; derived boleh cascade.
4. Jangan menyalin blok yang ditandai `DEPRECATED v3.3` di spec.
5. File 001–007 sudah dijalankan pada Postgres 17 (PGlite/WASM) dengan stub `auth.users`: migration bersih, fixture valid, 4 negative ownership test gagal sesuai harapan. Verifikasi di Supabase lokal tetap menunggu Docker.
6. Replay diuji untuk beli, jual, transfer, dividen saham, split 1:2/1:5, reverse 5:1 (T25/T29), agregasi pecahan lot nol lembar, cash compensation, split lalu jual, idempotensi recompute, dan snapshot harian idempoten.

## Menjalankan nanti

```bash
supabase start
supabase db reset
```

Setelah 005–010 tersedia, jalankan test SQL dengan role `authenticated`, bukan `postgres`.
