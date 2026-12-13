# ADR-005 — Composite ownership FK sejak migration awal

- **Status:** Accepted
- **Tanggal:** 13 Desember 2026
- **Spec:** v3.3 §18.2.6, §18.3
- **Menggantikan:** FK single-column dan `on delete cascade` v3.2

## Konteks

v3.2 memakai FK satu kolom (`sekuritas_id references sekuritas(id)`) dan beberapa `on delete cascade`. RLS membatasi baris yang terlihat, tetapi tidak menjamin bahwa `sekuritas_id` yang dirujuk benar-benar milik user yang sama. User B dapat membuat transaksi dengan `user_id=B` dan broker milik A jika validasi aplikasi lolos. Cascade juga dapat menghapus data finansial saat broker dihapus.

## Keputusan

1. Setiap tabel induk yang dirujuk lintas tabel mendapat candidate key `(user_id, id)`.
2. FK sumber data memakai composite `(user_id, <ref>_id) references <tabel>(user_id, id)`.
3. Broker dan sumber finansial memakai `on delete restrict`, bukan cascade. Derived table (lot, alokasi) boleh cascade karena dibangun ulang.
4. `ON DELETE SET NULL` tidak dipakai pada composite FK karena akan mencoba mengosongkan `user_id` yang `NOT NULL`; pelepasan relasi dilakukan eksplisit lewat RPC/trigger.
5. `snapshot_portofolio.sekuritas_id` boleh NULL untuk baris total; `MATCH SIMPLE` melewati FK saat NULL.
6. `posisi_lots.referensi_id` polimorfik tidak diberi FK; kepemilikan divalidasi di replay.
7. Negative test T49 wajib: user B tidak bisa memakai broker user A lewat RPC, SQL langsung, maupun service role.

## Konsekuensi

- Semua tabel baru wajib mendefinisikan candidate key sebelum composite FK.
- Migration awal lebih panjang, tetapi tidak perlu patch keamanan belakangan.
- Hapus broker harus lewat guard dan hanya jika tidak ada data.
- `rpc_rekonsiliasi` memeriksa baris lintas user.

## Alternatif yang ditolak

- **Hanya RLS:** tidak menjamin integritas referensial.
- **Validasi di aplikasi:** bisa dilewati dengan SQL/service role.
- **Cascade untuk broker:** berisiko kehilangan riwayat transaksi.

## Rujukan

- `docs/SPEC.md` §18.2.6, §18.3, §18.8
- Test T49
