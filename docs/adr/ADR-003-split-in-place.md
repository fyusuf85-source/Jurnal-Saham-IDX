# ADR-003 — Split/reverse split memutasi lot in-place

- **Status:** Accepted
- **Tanggal:** 13 Desember 2026
- **Spec:** v3.3 §18.5
- **Menggantikan:** model lot turunan v3.2 (`lot_tujuan_id`, `modal_gantung`)

## Konteks

v3.2 memodelkan split dengan membuat lot turunan dan memindahkan sebagian modal ke `modal_gantung`. Model ini menggandakan baris lot, memutus `unique(transaksi_beli_id)`, menyulitkan audit provenance, dan meninggalkan modal tanpa lot saat hasil split pecahan.

## Keputusan

1. Split tidak membuat lot baru. Lot yang sama dimutasi in-place: `lembar_awal`, `lembar_sisa`, `modal_sisa`, `harga_net`.
2. Jejak before/after disimpan di `aksi_korporasi_lot_allocations`: `lot_id`, `lembar_sebelum`, `lembar_sesudah`, `modal_sebelum`, `modal_sesudah`, `kuantitas_teoritis`, `kuantitas_pecahan`, `modal_pecahan`, `status`.
3. Tidak ada `modal_gantung`. Modal yang tidak melekat pada lembar bulat menjadi `modal_pecahan` pada lot asal, atau dialihkan eksplisit dengan `modal_dialihkan_dari_lot_id`.
4. Jika `lembar_sesudah = 0`, baris lot dipertahankan dengan `lembar_sisa=0`, `modal_sisa=0`; `lembar_awal` tidak diubah ke 0.
5. Largest remainder memakai tie-break deterministik `(tanggal_beli, sumber_prioritas, sumber_seq, lot_id)`.
6. Verifikasi: `sum(modal_sebelum) = sum(modal_sesudah) + sum(modal_pecahan) + sum(modal_dialihkan)` per aksi/broker, toleransi Rp0,01.
7. Aturan aksi yang tidak dikenal menghasilkan status `perlu_konfirmasi`, bukan pemrosesan diam-diam.

## Konsekuensi

- Jumlah lot tidak bertambah setelah split; provenance tetap satu baris per pembelian.
- `posisi_lots.id` stabil, sehingga alokasi jual/transfer lintas split dapat diaudit.
- Skema alokasi split harus dibuat ulang (lihat §18.2.5); database v3.2 memerlukan migration khusus.
- Test T29–T32 dan T47, T48 mengunci perilaku ini.

## Alternatif yang ditolak

- **Lot turunan per split:** memutus relasi pembelian dan menggandakan data.
- **Menyesuaikan transaksi historis:** melanggar P-6 dan merusak audit.
- **Modal mengambang di tabel aksi:** tidak jelas lot mana yang memiliki modal.

## Rujukan

- `docs/SPEC.md` §18.2.5, §18.5
- Test T29–T32, T47, T48
