# ADR-002 — `modal_sisa` per lot sebagai cost basis otoritatif

- **Status:** Accepted
- **Tanggal:** 13 Desember 2026
- **Spec:** v3.3 §18.2.1, §18.4
- **Terkait:** ADR-003 (split in-place), ADR-004 (kompensasi kas)

## Konteks

v3.2 menyimpan cost basis sebagai `harga_net` per lembar dan menghitung realized dari selisih harga. Pembulatan per lembar membuat total modal lot tidak pernah persis sama dengan uang yang dikeluarkan, dan jual parsial dapat menghasilkan selisih Rp0,01–Rp1,00 yang menumpuk. Split juga memaksa pembagian harga per lembar yang tidak eksak.

## Keputusan

1. Tambahkan `posisi_lots.modal_sisa numeric(20,2)` sebagai **modal Rupiah yang masih melekat** pada lot terbuka. Ini sumber kebenaran.
2. `harga_net` menjadi cache tampilan: `round(modal_sisa / lembar_sisa, 4)`.
3. Tambahkan `jual_lot_allocations.modal_keluar numeric(20,2)`; `realized_pl = round(proceeds - modal_keluar, 2)`.
4. Saat lot habis, `modal_sisa = 0`; baris lot tetap disimpan untuk audit.
5. Hanya ada **satu mesin replay**: `fn_replay_core(p_user, p_sampai)`. `fn_recompute_user` mempersist hasil; snapshot memakai core yang sama dengan cutoff. Tidak boleh ada implementasi loop kedua.
6. Urutan event: `(tanggal, prioritas, seq)`, prioritas split=0, beli=1, dividen saham=2, transfer=3, jual=4. `created_at` bukan tie-breaker.
7. Transfer memindahkan `modal_sisa` secara proporsional; total modal semua broker sebelum = sesudah.
8. Invariant: `sum(modal_sisa) = posisi_saham.total_modal_beli`, `sum(realized_pl jual) + sum(realized_korporasi) = posisi_saham.realized_pl`.

## Konsekuensi

- Semua perhitungan fee memakai helper `fn_harga_net_beli`/`fn_harga_net_jual`.
- Migration awal harus memuat `modal_sisa` dan `modal_keluar`; tidak ada migration tambalan.
- Replay lebih mahal sedikit, tetapi deterministik dan dapat diaudit.
- Test T45, T46, T50, T51 mengunci perilaku ini.

## Alternatif yang ditolak

- **Harga per lembar sebagai sumber kebenaran:** pembulatan tidak dapat direkonsiliasi.
- **Menyimpan modal di transaksi saja:** jual parsial dan split tidak dapat dilacak per lot.
- **Dua implementasi replay (snapshot dan recompute):** rawan divergensi.

## Rujukan

- `docs/SPEC.md` §18.2.1, §18.4, §18.7
- Test T45, T46, T50, T51
