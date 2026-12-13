# ADR-001 — Hybrid write path: direct-write vs RPC-only

- **Status:** Accepted
- **Tanggal:** 13 Desember 2026
- **Spec:** v3.3 §18.1, §18.8
- **Menggantikan:** asumsi implisit v3.2 bahwa semua tabel bisa ditulis lewat PostgREST selama RLS aktif

## Konteks

Spec v3.2 mewajibkan RLS pada semua tabel, tetapi tidak menetapkan jalur tulis. Supabase memberikan grant default ke `anon`/`authenticated`, sehingga RLS saja tidak mencegah client menulis ke tabel yang seharusnya hanya diisi oleh replay atau RPC. Di sisi lain, memaksa semua tulis lewat RPC membuat form sederhana (dana, broker, harga manual) menjadi berat dan rawan bug.

## Keputusan

Tabel dibagi menjadi lima kategori:

1. **Direct-write** — `profiles`, `sekuritas`, `arus_dana`, `watchlist`, `harga_manual`, `reminder_dismissed`: client boleh DML lewat PostgREST dengan RLS, constraint, dan trigger.
2. **Direct-write terbatas** — `notifikasi`: client hanya SELECT/UPDATE/DELETE; INSERT hanya lewat fungsi definer.
3. **RPC-only** — `transaksi`, `transfer_saham`, `dividen`, `aksi_korporasi`, `aksi_korporasi_kompensasi`, `rencana_trading`, `import_batches`: SELECT untuk `authenticated`, DML dicabut, mutasi hanya lewat RPC `security definer`.
4. **Read-only derived** — `posisi_lots`, `jual_lot_allocations`, `transfer_lot_allocations`, `aksi_korporasi_lot_allocations`, `realized_korporasi`, `posisi_saham`, `snapshot_portofolio`, `log_perubahan`: SELECT saja.
5. **Service-only** — `sync_log`: tanpa policy/grant untuk user.

Grant default Supabase dicabut eksplisit; setiap fungsi definer memakai `auth.uid()`, `search_path=''`, validasi ownership, dan `grant execute` hanya ke `authenticated`.

## Konsekuensi

- Form transaksi/transfer memanggil RPC, bukan `supabase.from(...).insert()`.
- Invariant FIFO, fee, dan ownership tidak bisa dilewati dari client.
- Jumlah RPC bertambah, tetapi masing-masing punya kontrak JSON yang seragam.
- Test T44 wajib membuktikan grant, bukan hanya RLS.

## Alternatif yang ditolak

- **Semua lewat RPC:** terlalu banyak boilerplate untuk data sederhana dan memperlambat Fase 1.
- **Semua direct-write:** replay bisa dipicu tidak konsisten dan derived table bisa ditulis manual.
- **Hanya RLS tanpa revoke grant:** tidak aman; grant default Supabase tetap ada.

## Rujukan

- `docs/SPEC.md` §18.1, §18.8, §18.9
- Test T44, T49, T52
