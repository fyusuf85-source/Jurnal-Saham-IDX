# ADR-004 — Harga cash compensation disimpan sebagai input persisten

- **Status:** Accepted
- **Tanggal:** 13 Desember 2026
- **Spec:** v3.3 §18.2.3, §18.2.4, §18.6
- **Terkait:** ADR-003

## Konteks

Saat reverse split menghasilkan pecahan, bursa membayar kompensasi tunai dengan harga yang ditetapkan kemudian. v3.2 menaruh `harga_cash_compensation` di tabel hasil replay. Karena replay menghapus dan membangun ulang tabel hasil, harga tersebut hilang setiap recompute, dan realized dapat berubah atau hilang.

## Keputusan

1. Harga kompensasi adalah **input user**, disimpan di `aksi_korporasi_kompensasi` (unik per `user_id, aksi_korporasi_id, sekuritas_id`), bukan di tabel hasil.
2. `realized_korporasi` adalah **hasil replay**: satu baris per lot dengan `lembar_pecahan`, `modal_pecahan`, `harga_kompensasi`, `nilai_kompensasi`, `realized_pl`.
3. Tanpa harga: allocation berstatus `menunggu_harga`; tidak ada baris `realized_korporasi`; tidak ada realized fiktif.
4. `rpc_input_kompensasi` (definer) memvalidasi ownership, harga > 0, dan idempotensi, lalu memicu replay.
5. Kas kompensasi dicatat di `arus_dana` tipe `koreksi`, arah `masuk`, dengan `metadata.jenis='cash_compensation'`; replay tidak membuat kas sendiri.
6. `posisi_saham.realized_pl` = realized jual + realized korporasi; laporan wajib menampilkan komponennya.

## Konsekuensi

- Replay dapat dijalankan berkali-kali tanpa kehilangan harga.
- Input harga dua kali tidak membuat baris kas ganda.
- Laporan realized memiliki dua komponen yang harus terlihat.
- Test T48 dan T51 mengunci perilaku ini.

## Alternatif yang ditolak

- **Harga di tabel hasil replay:** hilang saat rebuild.
- **Langsung membuat kas saat split:** kas fiktif sebelum harga resmi ada.
- **Menganggap pecahan sebagai kerugian:** tidak sesuai ekonomi transaksi.

## Rujukan

- `docs/SPEC.md` §18.2.3, §18.2.4, §18.6
- Test T48, T52
