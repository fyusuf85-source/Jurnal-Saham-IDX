# Changelog

## [3.3.1] — 28 Desember 2026

### Ditambahkan
- Migration `020_rpc_impor_arus_dana.sql`: Impor atomik arus kas (setoran, penarikan, biaya, bunga, koreksi) dengan validasi baris, kunci idempotensi (`idempotency_key`), dan pencegahan insert parsial.
- Migration `021_rpc_impor_arus_dana_dedup.sql`: Perbaikan race condition idempotensi impor arus kas (`on conflict (user_id, idempotency_key) do nothing` + fallback batch_id); rollback batch bila validasi atau insert gagal.
- Test SQL `supabase/tests/007_cash_import.sql` (T59–T63): Menguji impor sukses, idempotensi, penolakan baris tidak valid, isolasi broker user lain, dan batasan max 500 baris (total 41 SQL test lulus).
- Pembaruan UI Impor (`ImporPage.tsx`): Alur khusus untuk impor arus kas Stockbit dengan file picker terpisah, pratinjau data, dan manajemen batch.
- Perbaikan kontras aksesibilitas tema (`--muted-foreground` dan `--profit`) memenuhi standar AA.

Konsolidasi v3.2 + Amendemen Kanonik §18. Tidak ada perubahan keputusan LOCKED P-1..P-9.

### Ditambahkan

- **V-1 Hybrid write path:** kategori direct-write, RPC-only, derived read-only, service-only; grant/revoke eksplisit; matriks RPC (§18.1, §18.8).
- **V-2 `modal_sisa` per lot:** cost basis Rupiah otoritatif; `modal_keluar` pada alokasi jual; helper fee tunggal; satu mesin replay `fn_replay_core` dengan cutoff (§18.2.1, §18.4, §18.7).
- **V-3 Split in-place:** lot dimutasi, bukan diturunkan; jejak before/after; largest remainder deterministik (§18.5).
- **V-4 Cash compensation persisten:** tabel input `aksi_korporasi_kompensasi`, hasil `realized_korporasi`, status `menunggu_harga` (§18.2.3, §18.2.4, §18.6).
- **V-5 Satu replay engine:** `fn_replay_core`, `fn_recompute_user`, cutoff snapshot; larangan implementasi kedua (§18.4).
- **V-6 Composite ownership:** candidate key `(user_id, id)`, FK `(user_id, ref_id)`, restrict untuk sumber data (§18.2.6, §18.3).
- **V-7 Backup lengkap:** `saham`, `harga_harian`, `benchmark_ihsg`, `hari_bursa`, `aksi_korporasi_kompensasi`; derived dibangun ulang (§18.11).
- **V-8 Security matrix:** RPC definer/invoker, pola `auth.uid()`, `search_path=''`, grant hanya `authenticated` (§18.8).
- **V-9 Satuan `lembar`:** RPC tidak memakai field `lot`; UI boleh menampilkan lot (§18.10).
- **V-10 Perbaikan test:** T10 kanonik 77,00; duplikat T33 dihapus; T29–T32 diurutkan; test baru T44–T52 (§18.12).
- **HMETD:** `kode_saham`, `metadata`, `client_request_id`, constraint (§18.2.2).
- **Idempotency:** unique index parsial pada `arus_dana`, `transfer_saham`, `dividen`, `aksi_korporasi`.
- **Dokumen:** 5 ADR P0, `PLAN.md`, `CHANGELOG.md`.

### Diubah

- `posisi_lots.harga_net` menjadi cache tampilan; `modal_sisa` otoritatif.
- `jual_lot_allocations.realized_pl` dihitung dari `proceeds - modal_keluar`.
- `aksi_korporasi_lot_allocations` didefinisikan ulang tanpa `lot_tujuan_id`/`harga_cash_compensation`; ditambahkan RLS select-only.
- `rpc_bangun_ulang_snapshot` dan `rpc_reminder_cerdas` menjadi definer (menulis tabel select-only).
- `notifikasi` tanpa insert policy; insert lewat definer.
- `transaksi.fee_pct` tetap NOT NULL tanpa default; RPC/trigger mengisi.

### Diperbaiki

- Mojibake arsip v3.2: 960 sekuens diperbaiki, 0 replacement char.
- Referensi bagian §0 ke §18.
- Judul "Tahap Lokal dan Online".

### Catatan migrasi

- Database baru: delta v3.3 digabung ke migration 001–010.
- Database v3.2: backup, cek data yatim, jalankan migration delta, replay ulang, verifikasi invariant.
- Blok SQL bertanda `DEPRECATED v3.3` tidak boleh disalin.

### Test

- T10: 77,00 (4/5 on-time); 81,00 hanya untuk skenario 5/5.
- T33: satu definisi (snapshot idempoten).
- T44–T52: hybrid path, `modal_sisa`, transfer, split in-place, kompensasi, ownership, determinisme, backup, idempotency.

## [3.2] — sebelumnya

Lihat `docs/archive/SPEC_v3.2_repaired.md`. Tidak diubah.
