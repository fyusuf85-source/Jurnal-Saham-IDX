-- ============================================================
-- 003_split.sql
-- Jurnal Saham IDX — Personal Edition
-- Test aksi korporasi: T12 (reverse split bulat), T19 (split +
-- backdated + jual), T25 (split pecahan 0,2 lembar).
-- Spec v3.3 §18.5, §18.6, §11.2, Prompt 14.
--
-- Jalankan di database lokal / PGlite, dalam transaksi yang
-- di-rollback.
-- ============================================================

begin;

create temp table if not exists test_hasil (
  no text,
  nama text,
  ok boolean,
  detail text
) on commit drop;

create or replace function pg_temp.tc_report(
  p_no text,
  p_nama text,
  p_ok boolean,
  p_detail text default null
) returns void
language plpgsql
as $$
begin
  insert into test_hasil (no, nama, ok, detail)
  values (p_no, p_nama, coalesce(p_ok, false), p_detail);
end;
$$;

-- ============================================================
-- T12 — Reverse split 5:1: 10 lot @1.000 -> 2 lot @5.000
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000012', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000012', 't12@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000121',
        '00000000-0000-0000-0000-000000000012',
        'Broker T12', 0, 0);

do $$
declare
  v_buy jsonb;
  v_aksi jsonb;
  v_lembar integer;
  v_modal numeric;
  v_avg numeric;
  v_real numeric;
  v_lot_lembar integer;
  v_lot_harga numeric;
  v_alloc_status text;
  v_pecahan numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-06', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000121',
    p_lembar => 1000, p_harga => 1000, p_fee_pct => 0);

  v_aksi := public.rpc_aksi_korporasi_simpan(
    p_kode => 'BBRI', p_jenis => 'reverse_split',
    p_tanggal => '2025-01-10', p_rasio_lama => 5, p_rasio_baru => 1);

  select lembar, total_modal_beli, avg_cost, realized_pl
    into v_lembar, v_modal, v_avg, v_real
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000012'
    and sekuritas_id = '00000000-0000-0000-0000-000000000121'
    and kode_saham = 'BBRI';

  select lembar_sisa, harga_net into v_lot_lembar, v_lot_harga
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000012'
    and sekuritas_id = '00000000-0000-0000-0000-000000000121'
    and kode_saham = 'BBRI'
    and lembar_sisa > 0;

  select status, kuantitas_pecahan into v_alloc_status, v_pecahan
  from public.aksi_korporasi_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000012'
    and aksi_korporasi_id = (v_aksi->>'id')::uuid;

  perform pg_temp.tc_report(
    'T12', 'Reverse split 5:1 (10 lot @1.000 -> 2 lot @5.000, modal tetap)',
    v_buy->>'ok' = 'true' and v_aksi->>'ok' = 'true'
      and v_lembar = 200 and v_modal = 1000000.00
      and v_avg = 5000.0000 and v_real = 0
      and v_lot_lembar = 200 and v_lot_harga = 5000.0000
      and v_alloc_status = 'selesai' and v_pecahan = 0,
    format('lembar=%s modal=%s avg=%s lot=%s@%s status=%s pecahan=%s',
      v_lembar, v_modal, v_avg, v_lot_lembar, v_lot_harga,
      v_alloc_status, v_pecahan));
end;
$$;

-- ============================================================
-- T19 — Split + backdated: beli 1.000 @1.000, split 1:5,
-- jual 1.000 @300, edit beli jadi 1.200 @1.200
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000019', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000019', 't19@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000191',
        '00000000-0000-0000-0000-000000000019',
        'Broker T19', 0, 0);

do $$
declare
  v_buy jsonb;
  v_buy_id uuid;
  v_split jsonb;
  v_sell jsonb;
  v_edit jsonb;
  v_lembar integer;
  v_modal numeric;
  v_avg numeric;
  v_real numeric;
  v_alloc_lembar integer;
  v_alloc_harga numeric;
  v_alloc_real numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000191',
    p_lembar => 1000, p_harga => 1000, p_fee_pct => 0);
  v_buy_id := (v_buy->>'id')::uuid;

  v_split := public.rpc_aksi_korporasi_simpan(
    p_kode => 'BBRI', p_jenis => 'split',
    p_tanggal => '2025-02-10', p_rasio_lama => 1, p_rasio_baru => 5);

  v_sell := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-15', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000191',
    p_lembar => 1000, p_harga => 300, p_fee_pct => 0);

  -- Edit backdated: beli pertama menjadi 1.200 lembar @1.200.
  v_edit := public.rpc_transaksi_simpan(
    p_id => v_buy_id,
    p_tanggal => '2025-02-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000191',
    p_lembar => 1200, p_harga => 1200, p_fee_pct => 0);

  select lembar, total_modal_beli, avg_cost, realized_pl
    into v_lembar, v_modal, v_avg, v_real
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000019'
    and sekuritas_id = '00000000-0000-0000-0000-000000000191'
    and kode_saham = 'BBRI';

  select coalesce(sum(lembar_dialokasikan), 0)::integer,
         min(harga_beli_net),
         coalesce(sum(realized_pl), 0)
    into v_alloc_lembar, v_alloc_harga, v_alloc_real
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000019'
    and trx_jual_id = (v_sell->>'id')::uuid;

  perform pg_temp.tc_report(
    'T19', 'Split + backdated (60 lot @240, realized 60.000, sisa 50 lot, modal 1.200.000)',
    v_buy->>'ok' = 'true' and v_split->>'ok' = 'true'
      and v_sell->>'ok' = 'true' and v_edit->>'ok' = 'true'
      and v_lembar = 5000 and v_modal = 1200000.00
      and v_avg = 240.0000 and v_real = 60000.00
      and v_alloc_lembar = 1000 and v_alloc_harga = 240
      and v_alloc_real = 60000.00,
    format('lembar=%s modal=%s avg=%s realized=%s alokasi=%s@%s/%s',
      v_lembar, v_modal, v_avg, v_real,
      v_alloc_lembar, v_alloc_harga, v_alloc_real));
end;
$$;

-- ============================================================
-- T25 — Split pecahan: 101 lembar reverse 5:1
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000025', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000025', 't25@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000251',
        '00000000-0000-0000-0000-000000000025',
        'Broker T25', 0, 0);

do $$
declare
  v_buy jsonb;
  v_aksi jsonb;
  v_lembar integer;
  v_modal integer;
  v_avg numeric;
  v_real numeric;
  v_alloc_status text;
  v_pecahan numeric;
  v_modal_pecahan numeric;
  v_realized_count integer;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-03-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000251',
    p_lembar => 101, p_harga => 1000, p_fee_pct => 0);

  v_aksi := public.rpc_aksi_korporasi_simpan(
    p_kode => 'BBRI', p_jenis => 'reverse_split',
    p_tanggal => '2025-03-10', p_rasio_lama => 5, p_rasio_baru => 1);

  select lembar, total_modal_beli, avg_cost, realized_pl
    into v_lembar, v_modal, v_avg, v_real
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000025'
    and sekuritas_id = '00000000-0000-0000-0000-000000000251'
    and kode_saham = 'BBRI';

  select status, kuantitas_pecahan, modal_pecahan
    into v_alloc_status, v_pecahan, v_modal_pecahan
  from public.aksi_korporasi_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000025'
    and aksi_korporasi_id = (v_aksi->>'id')::uuid;

  select count(*) into v_realized_count
  from public.realized_korporasi
  where user_id = '00000000-0000-0000-0000-000000000025';

  perform pg_temp.tc_report(
    'T25', 'Split pecahan 101 lembar reverse 5:1 (20 lembar + 0,2 pecahan menunggu harga)',
    v_buy->>'ok' = 'true' and v_aksi->>'ok' = 'true'
      and v_lembar = 20 and v_modal = 100000
      and v_avg = 5000.0000 and v_real = 0
      and v_alloc_status = 'menunggu_harga'
      and v_pecahan = 0.2 and v_modal_pecahan = 1000.00
      and v_realized_count = 0,
    format('lembar=%s modal=%s avg=%s realized=%s status=%s pecahan=%s modal_pecahan=%s realized_rows=%s',
      v_lembar, v_modal, v_avg, v_real, v_alloc_status,
      v_pecahan, v_modal_pecahan, v_realized_count));
end;
$$;

-- ============================================================
-- Hasil (dibaca runner sebelum rollback)
-- ============================================================
select no, nama, ok, detail from test_hasil order by no;

rollback;
