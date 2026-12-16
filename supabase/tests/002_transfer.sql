-- ============================================================
-- 002_transfer.sql
-- Jurnal Saham IDX — Personal Edition
-- Test transfer saham: T11 (dasar), T21 (FIFO), T26 (kurang),
-- T27 (hapus transfer setelah jual di tujuan).
-- Spec v3.3 §5.6, §11.2, §11.5, Prompt 14.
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
-- T11 — Transfer dasar: A 5 lot -> transfer 3 lot ke B
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000011', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000011', 't11@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values
  ('00000000-0000-0000-0000-000000000111',
   '00000000-0000-0000-0000-000000000011', 'Broker A T11', 0, 0),
  ('00000000-0000-0000-0000-000000000112',
   '00000000-0000-0000-0000-000000000011', 'Broker B T11', 0, 0);

do $$
declare
  v_buy jsonb;
  v_trf jsonb;
  v_la integer;
  v_lb integer;
  v_aa numeric;
  v_ab numeric;
  v_ma numeric;
  v_mb numeric;
  v_ra numeric;
  v_rb numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-06', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000111',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  v_trf := public.rpc_transfer_simpan(
    p_tanggal => '2025-01-07', p_kode => 'BBRI',
    p_sekuritas_asal => '00000000-0000-0000-0000-000000000111',
    p_sekuritas_tujuan => '00000000-0000-0000-0000-000000000112',
    p_lembar => 300, p_biaya => 0);

  select lembar, avg_cost, total_modal_beli, realized_pl
    into v_la, v_aa, v_ma, v_ra
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000011'
    and sekuritas_id = '00000000-0000-0000-0000-000000000111'
    and kode_saham = 'BBRI';

  select lembar, avg_cost, total_modal_beli, realized_pl
    into v_lb, v_ab, v_mb, v_rb
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000011'
    and sekuritas_id = '00000000-0000-0000-0000-000000000112'
    and kode_saham = 'BBRI';

  perform pg_temp.tc_report(
    'T11', 'Transfer dasar (A 2 lot, B 3 lot, modal total 500.000, realized 0)',
    v_buy->>'ok' = 'true' and v_trf->>'ok' = 'true'
      and v_la = 200 and v_lb = 300
      and v_aa = 1000.0000 and v_ab = 1000.0000
      and v_ma = 200000.00 and v_mb = 300000.00
      and v_ma + v_mb = 500000.00
      and v_ra = 0 and v_rb = 0,
    format('A=%s@%s/%s B=%s@%s/%s realized=%s/%s total_modal=%s',
      v_la, v_aa, v_ma, v_lb, v_ab, v_mb, v_ra, v_rb, v_ma + v_mb));
end;
$$;

-- ============================================================
-- T21 — Transfer FIFO: B jual 4 lot -> 3@1.000 + 1@1.200
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000021', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000021', 't21@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values
  ('00000000-0000-0000-0000-000000000211',
   '00000000-0000-0000-0000-000000000021', 'Broker A T21', 0, 0),
  ('00000000-0000-0000-0000-000000000212',
   '00000000-0000-0000-0000-000000000021', 'Broker B T21', 0, 0);

do $$
declare
  v_buy_a jsonb;
  v_trf jsonb;
  v_buy_b jsonb;
  v_jual_b jsonb;
  v_lembar_b integer;
  v_modal_b numeric;
  v_real_b numeric;
  v_lembar_a integer;
  v_real_a numeric;
  v_alloc_lembar integer;
  v_alloc_real numeric;
  v_alloc_harga numeric;
  v_sisa_b text;
begin
  v_buy_a := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000211',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  v_trf := public.rpc_transfer_simpan(
    p_tanggal => '2025-02-02', p_kode => 'BBRI',
    p_sekuritas_asal => '00000000-0000-0000-0000-000000000211',
    p_sekuritas_tujuan => '00000000-0000-0000-0000-000000000212',
    p_lembar => 300, p_biaya => 0);

  v_buy_b := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-03', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000212',
    p_lembar => 500, p_harga => 1200, p_fee_pct => 0);

  v_jual_b := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-04', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000212',
    p_lembar => 400, p_harga => 1500, p_fee_pct => 0);

  select lembar, total_modal_beli, realized_pl
    into v_lembar_b, v_modal_b, v_real_b
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000021'
    and sekuritas_id = '00000000-0000-0000-0000-000000000212'
    and kode_saham = 'BBRI';

  select lembar, realized_pl
    into v_lembar_a, v_real_a
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000021'
    and sekuritas_id = '00000000-0000-0000-0000-000000000211'
    and kode_saham = 'BBRI';

  select coalesce(sum(lembar_dialokasikan), 0)::integer,
         coalesce(sum(realized_pl), 0)
    into v_alloc_lembar, v_alloc_real
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000021'
    and trx_jual_id = (v_jual_b->>'id')::uuid;

  select min(harga_beli_net) into v_alloc_harga
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000021'
    and trx_jual_id = (v_jual_b->>'id')::uuid;

  select string_agg(
           lembar_sisa::text || '@' || harga_net::text,
           ',' order by tanggal_beli, sumber_prioritas, sumber_seq
         )
    into v_sisa_b
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000021'
    and sekuritas_id = '00000000-0000-0000-0000-000000000212'
    and kode_saham = 'BBRI'
    and lembar_sisa > 0;

  perform pg_temp.tc_report(
    'T21', 'Transfer FIFO (3@1.000 + 1@1.200, realized 180.000, sisa 400@1.200)',
    v_buy_a->>'ok' = 'true' and v_trf->>'ok' = 'true'
      and v_buy_b->>'ok' = 'true' and v_jual_b->>'ok' = 'true'
      and v_lembar_b = 400 and v_modal_b = 480000.00
      and v_real_b = 180000.00
      and v_lembar_a = 200 and v_real_a = 0
      and v_alloc_lembar = 400 and v_alloc_real = 180000.00
      and v_alloc_harga = 1000
      and v_sisa_b = '400@1200.0000',
    format('B=%s modal=%s realized=%s A=%s alokasi=%s@%s sisa=%s',
      v_lembar_b, v_modal_b, v_real_b, v_lembar_a,
      v_alloc_lembar, v_alloc_harga, v_sisa_b));
end;
$$;

-- ============================================================
-- T26 — Transfer kurang: 10 lot dari 5 lot ditolak
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000026', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000026', 't26@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values
  ('00000000-0000-0000-0000-000000000261',
   '00000000-0000-0000-0000-000000000026', 'Broker A T26', 0, 0),
  ('00000000-0000-0000-0000-000000000262',
   '00000000-0000-0000-0000-000000000026', 'Broker B T26', 0, 0);

do $$
declare
  v_buy jsonb;
  v_trf jsonb;
  v_trf_count integer;
  v_lembar_a integer;
  v_lembar_b integer;
  v_b_ada boolean;
  v_neg integer;
  v_bypass boolean := false;
  v_err text;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-03-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000261',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  v_trf := public.rpc_transfer_simpan(
    p_tanggal => '2025-03-02', p_kode => 'BBRI',
    p_sekuritas_asal => '00000000-0000-0000-0000-000000000261',
    p_sekuritas_tujuan => '00000000-0000-0000-0000-000000000262',
    p_lembar => 1000, p_biaya => 0);

  -- Bypass langsung (superuser) juga harus ditolak trigger replay.
  begin
    insert into public.transfer_saham
      (user_id, kode_saham, tanggal, sekuritas_asal, sekuritas_tujuan, lembar, biaya)
    values
      ('00000000-0000-0000-0000-000000000026', 'BBRI', '2025-03-02',
       '00000000-0000-0000-0000-000000000261',
       '00000000-0000-0000-0000-000000000262', 1000, 0);
  exception when others then
    v_bypass := sqlerrm like 'TRANSFER_INSUFFICIENT:%';
    v_err := sqlerrm;
  end;

  select count(*) into v_trf_count
  from public.transfer_saham
  where user_id = '00000000-0000-0000-0000-000000000026';

  select lembar into v_lembar_a
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000026'
    and sekuritas_id = '00000000-0000-0000-0000-000000000261'
    and kode_saham = 'BBRI';

  select exists(
    select 1 from public.posisi_saham
    where user_id = '00000000-0000-0000-0000-000000000026'
      and sekuritas_id = '00000000-0000-0000-0000-000000000262'
      and kode_saham = 'BBRI'
  ) into v_b_ada;

  select coalesce(lembar, 0) into v_lembar_b
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000026'
    and sekuritas_id = '00000000-0000-0000-0000-000000000262'
    and kode_saham = 'BBRI';
  v_lembar_b := coalesce(v_lembar_b, 0);

  select count(*) into v_neg
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000026'
    and (lembar_sisa < 0 or lembar_sisa > lembar_awal or modal_sisa < 0);

  perform pg_temp.tc_report(
    'T26', 'Transfer kurang ditolak (RPC valid=false + trigger, lot tidak negatif)',
    v_buy->>'ok' = 'true'
      and v_trf->>'ok' = 'false'
      and v_trf->>'error_code' = 'TRANSFER_INSUFFICIENT'
      and v_bypass
      and v_trf_count = 0
      and v_lembar_a = 500
      and (not v_b_ada or v_lembar_b = 0)
      and v_neg = 0,
    format('rpc=%s bypass=%s err=%s transfer_rows=%s A=%s B=%s lot_neg=%s',
      v_trf->>'ok', v_bypass, coalesce(v_err, '-'), v_trf_count,
      v_lembar_a, v_lembar_b, v_neg));
end;
$$;

-- ============================================================
-- T27 — Hapus transfer setelah ada jual di tujuan
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000027', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000027', 't27@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values
  ('00000000-0000-0000-0000-000000000271',
   '00000000-0000-0000-0000-000000000027', 'Broker A T27', 0, 0),
  ('00000000-0000-0000-0000-000000000272',
   '00000000-0000-0000-0000-000000000027', 'Broker B T27', 0, 0);

do $$
declare
  v_buy jsonb;
  v_trf jsonb;
  v_jual jsonb;
  v_hapus jsonb;
  v_trf_count integer;
  v_jual_count integer;
  v_lembar_a integer;
  v_lembar_b integer;
  v_real_b numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-04-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000271',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  v_trf := public.rpc_transfer_simpan(
    p_tanggal => '2025-04-02', p_kode => 'BBRI',
    p_sekuritas_asal => '00000000-0000-0000-0000-000000000271',
    p_sekuritas_tujuan => '00000000-0000-0000-0000-000000000272',
    p_lembar => 300, p_biaya => 0);

  v_jual := public.rpc_transaksi_simpan(
    p_tanggal => '2025-04-03', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000272',
    p_lembar => 200, p_harga => 1100, p_fee_pct => 0);

  -- Hapus transfer akan membuat jual 200 di B tidak punya saham -> replay
  -- harus gagal dan seluruh perubahan di-rollback.
  v_hapus := public.rpc_transfer_hapus((v_trf->>'id')::uuid);

  select count(*) into v_trf_count
  from public.transfer_saham
  where user_id = '00000000-0000-0000-0000-000000000027'
    and id = (v_trf->>'id')::uuid;

  select count(*) into v_jual_count
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000027'
    and id = (v_jual->>'id')::uuid;

  select lembar into v_lembar_a
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000027'
    and sekuritas_id = '00000000-0000-0000-0000-000000000271'
    and kode_saham = 'BBRI';

  select lembar, realized_pl into v_lembar_b, v_real_b
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000027'
    and sekuritas_id = '00000000-0000-0000-0000-000000000272'
    and kode_saham = 'BBRI';

  perform pg_temp.tc_report(
    'T27', 'Hapus transfer setelah jual di tujuan ditolak, data utuh',
    v_buy->>'ok' = 'true' and v_trf->>'ok' = 'true' and v_jual->>'ok' = 'true'
      and v_hapus->>'ok' = 'false'
      and v_trf_count = 1 and v_jual_count = 1
      and v_lembar_a = 200 and v_lembar_b = 100
      and v_real_b = 20000.00,
    format('hapus=%s transfer_rows=%s jual_rows=%s A=%s B=%s realized=%s',
      v_hapus, v_trf_count, v_jual_count, v_lembar_a, v_lembar_b, v_real_b));
end;
$$;

-- ============================================================
-- Hasil (dibaca runner sebelum rollback)
-- ============================================================
select no, nama, ok, detail from test_hasil order by no;

rollback;
