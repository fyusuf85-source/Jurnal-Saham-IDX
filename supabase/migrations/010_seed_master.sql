-- ============================================================
-- 010_seed_master.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §18.13.2, §17.5
--
-- Seed minimal:
-- - 10 saham blue chip sebagai master awal (bukan rekomendasi).
-- - Kalender 2026 Senin-Jumat sebagai FALLBACK SEMENTARA.
--   Semua baris ditandai sumber='fallback_weekday' dan verified_at NULL.
--   UI/skor wajib menampilkan calendar_estimated=true sampai kalender
--   resmi BEI dimuat.
-- - benchmark_ihsg sengaja TIDAK diisi nilai palsu. Isi dari sumber
--   resmi/EOD sebelum grafik IHSG dipakai.
-- ============================================================

insert into public.saham (kode, nama, sektor, papan)
values
  ('BBCA', 'Bank Central Asia', 'Perbankan', 'utama'),
  ('BBRI', 'Bank Rakyat Indonesia', 'Perbankan', 'utama'),
  ('BMRI', 'Bank Mandiri', 'Perbankan', 'utama'),
  ('BBNI', 'Bank Negara Indonesia', 'Perbankan', 'utama'),
  ('TLKM', 'Telkom Indonesia', 'Telekomunikasi', 'utama'),
  ('ASII', 'Astra International', 'Otomotif', 'utama'),
  ('UNVR', 'Unilever Indonesia', 'Konsumen Primer', 'utama'),
  ('ICBP', 'Indofood CBP Sukses Makmur', 'Konsumen Primer', 'utama'),
  ('INDF', 'Indofood Sukses Makmur', 'Konsumen Primer', 'utama'),
  ('ANTM', 'Aneka Tambang', 'Barang Baku', 'utama')
on conflict (kode) do nothing;

-- Fallback kalender: jangan menimpa kalender resmi yang sudah ada.
insert into public.hari_bursa
  (tanggal, is_trading_day, keterangan, sumber, verified_at)
select
  d::date,
  true,
  'Fallback Senin-Jumat 2026; belum diverifikasi terhadap kalender BEI',
  'fallback_weekday',
  null
from generate_series(
  date '2026-01-01',
  date '2026-12-31',
  interval '1 day'
) d
where extract(isodow from d) between 1 and 5
on conflict (tanggal) do nothing;

-- Catatan operasional:
-- 1. Saat kalender resmi BEI tersedia, UPDATE baris yang sesuai:
--    sumber='bei', verified_at=now(), keterangan=...
-- 2. Hari libur nasional/cuti bersama harus diubah menjadi
--    is_trading_day=false, bukan dihapus.
-- 3. Jangan mengisi benchmark_ihsg dengan angka karangan.
