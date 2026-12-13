-- ============================================================
-- 007_views.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §4.6, §18.7.2, §17.6
--
-- Semua view memakai security_invoker agar RLS tabel dasar berlaku.
-- Grant/revoke dilakukan di 009_rls_grants.sql.
-- ============================================================

-- ---------- Buku kas kanonik ----------
-- Satu-satunya sumber kebenaran kas. Beli/jual memakai helper yang
-- sama dengan replay FIFO (§18.7.2).
create or replace view public.v_cash_ledger
with (security_invoker = true) as
select
  a.user_id,
  a.sekuritas_id,
  a.tanggal,
  case when a.arah = 'masuk' then a.jumlah else -a.jumlah end as amount,
  'arus_dana'::text as sumber,
  a.id as referensi_id
from public.arus_dana a

union all

select
  t.user_id,
  t.sekuritas_id,
  t.tanggal,
  -round(t.lembar * public.fn_harga_net_beli(t.harga, t.fee_pct), 2) as amount,
  'beli'::text,
  t.id
from public.transaksi t
where t.tipe = 'beli'

union all

select
  t.user_id,
  t.sekuritas_id,
  t.tanggal,
  round(t.lembar * public.fn_harga_net_jual(t.harga, t.fee_pct), 2) as amount,
  'jual'::text,
  t.id
from public.transaksi t
where t.tipe = 'jual'

union all

select
  d.user_id,
  d.sekuritas_id,
  d.tanggal_bayar,
  d.total_bersih as amount,
  'dividen'::text,
  d.id
from public.dividen d
where d.tipe = 'tunai'

union all

select
  tr.user_id,
  tr.sekuritas_asal,
  tr.tanggal,
  -tr.biaya as amount,
  'transfer_biaya'::text,
  tr.id
from public.transfer_saham tr
where tr.biaya > 0;

-- ---------- Posisi agregat lintas broker ----------
create or replace view public.v_posisi_total
with (security_invoker = true) as
select
  user_id,
  kode_saham,
  sum(lembar)::integer as lembar,
  case
    when sum(lembar) > 0
    then round(sum(total_modal_beli) / sum(lembar), 4)
    else 0
  end as avg_cost,
  sum(total_modal_beli)::numeric(20,2) as total_modal_beli,
  sum(realized_pl)::numeric(20,2) as realized_pl
from public.posisi_saham
group by user_id, kode_saham;

-- ---------- Posisi aktif per broker (dashboard) ----------
-- Baris flat tetap tersimpan di posisi_saham, tetapi tidak masuk view ini.
create or replace view public.v_posisi_aktif
with (security_invoker = true) as
select
  p.user_id,
  p.sekuritas_id,
  sk.nama as sekuritas_nama,
  p.kode_saham,
  sh.nama as nama_saham,
  p.lembar,
  p.avg_cost,
  p.total_modal_beli,
  p.realized_pl,
  p.updated_at
from public.posisi_saham p
join public.sekuritas sk
  on sk.user_id = p.user_id and sk.id = p.sekuritas_id
join public.saham sh
  on sh.kode = p.kode_saham
where p.lembar > 0;

-- ---------- Saldo kas per broker ----------
create or replace view public.v_kas_broker
with (security_invoker = true) as
select
  c.user_id,
  c.sekuritas_id,
  sum(c.amount)::numeric(20,2) as saldo_kas
from public.v_cash_ledger c
group by c.user_id, c.sekuritas_id;
