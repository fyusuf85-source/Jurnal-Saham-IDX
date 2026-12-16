-- ============================================================
-- 001_fifo.sql
-- Jurnal Saham IDX — Personal Edition
-- Test inti: FIFO (T1–T4), split (T5), dividen (T6–T7),
-- snapshot (T8, T22), backdated/seq (T9), skor disiplin (T10),
-- concurrency serial (T13), cash ledger (T14), TWR (T15).
-- Spec v3.3 §11.2, Prompt 14.
--
-- Jalankan di database lokal / PGlite, dalam transaksi yang
-- di-rollback. Setiap test menulis ke test_hasil dan tidak
-- pernah mengubah data production.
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
-- T1 — FIFO dasar
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000001', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000001', 't1@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000101',
        '00000000-0000-0000-0000-000000000001',
        'Broker T1', 0.0015, 0.0025);

do $$
declare
  v_b1 jsonb;
  v_b2 jsonb;
  v_j jsonb;
  v_lembar integer;
  v_realized numeric;
  v_modal numeric;
  v_avg numeric;
begin
  v_b1 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-06', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 500, p_harga => 8000, p_fee_pct => 0.0015);
  v_b2 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-07', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 500, p_harga => 8500, p_fee_pct => 0.0015);
  v_j := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-08', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 300, p_harga => 9000, p_fee_pct => 0.0025);

  select lembar, realized_pl, total_modal_beli, avg_cost
    into v_lembar, v_realized, v_modal, v_avg
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000001'
    and sekuritas_id = '00000000-0000-0000-0000-000000000101'
    and kode_saham = 'BBRI';

  perform pg_temp.tc_report(
    'T1', 'FIFO dasar',
    v_b1->>'ok' = 'true' and v_b2->>'ok' = 'true' and v_j->>'ok' = 'true'
      and v_lembar = 700
      -- Catatan erratum SPEC v3.3 §11.3: contoh menghitung jual 3 lot
      -- sebagai 2 lot batch 1 + 1 lot batch 2 padahal batch 1 masih
      -- punya 5 lot. FIFO sejati mengambil 3 lot dari batch 1:
      -- 300 x (8.977,50 - 8.012,00) = 289.650,00; sisa 2@8.012 +
      -- 5@8.512,75 = 5.858.775,00; avg 8.369,6786.
      and v_realized = 289650.00
      and v_modal = 5858775.00
      and round(v_avg, 2) = 8369.68,
    format('lembar=%s realized=%s modal=%s avg=%s',
      v_lembar, v_realized, v_modal, v_avg));
end;
$$;

-- ============================================================
-- T2 — Oversell ditolak RPC dan trigger (bypass)
-- ============================================================
do $$
declare
  v_r jsonb;
  v_before integer;
  v_after integer;
  v_bypass_ok boolean := false;
  v_err text;
  v_neg integer;
begin
  select count(*) into v_before
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000001';

  v_r := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-09', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 99900, p_harga => 9000, p_fee_pct => 0.0025);

  begin
    insert into public.transaksi
      (user_id, sekuritas_id, tanggal, kode_saham, tipe,
       lembar, harga, fee_pct)
    values
      ('00000000-0000-0000-0000-000000000001',
       '00000000-0000-0000-0000-000000000101',
       '2025-01-09', 'BBRI', 'jual', 99900, 9000, 0.0025);
  exception when others then
    v_bypass_ok := sqlerrm like 'OVERSELL:%';
    v_err := sqlerrm;
  end;

  select count(*) into v_after
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000001';

  select count(*) into v_neg
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000001'
    and (lembar_sisa < 0 or lembar_sisa > lembar_awal or modal_sisa < 0);

  perform pg_temp.tc_report(
    'T2', 'Oversell ditolak (RPC valid=false + trigger)',
    v_r->>'ok' = 'false'
      and v_r->>'error_code' = 'OVERSELL'
      and v_after = v_before
      and v_bypass_ok
      and v_neg = 0,
    format('rpc=%s bypass=%s err=%s lot_negatif=%s',
      v_r, v_bypass_ok, coalesce(v_err, '-'), v_neg));
end;
$$;

-- ============================================================
-- T3 — Edit beli pertama 8.000 -> 8.200
-- ============================================================
do $$
declare
  v_buy uuid;
  v_r jsonb;
  v_lembar integer;
  v_realized numeric;
  v_modal numeric;
  v_avg numeric;
begin
  select id into v_buy
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000001'
    and tipe = 'beli' and harga = 8000;

  v_r := public.rpc_transaksi_simpan(
    p_id => v_buy, p_tanggal => '2025-01-06', p_kode => 'BBRI',
    p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 500, p_harga => 8200, p_fee_pct => 0.0015);

  select lembar, realized_pl, total_modal_beli, avg_cost
    into v_lembar, v_realized, v_modal, v_avg
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000001'
    and sekuritas_id = '00000000-0000-0000-0000-000000000101'
    and kode_saham = 'BBRI';

  perform pg_temp.tc_report(
    'T3', 'Edit beli 8.000 -> 8.200',
    v_r->>'ok' = 'true'
      and v_lembar = 700
      -- FIFO sejati atas fixture §11 (lihat catatan erratum T1):
      -- 300 x (8.977,50 - 8.212,30) = 229.560,00; sisa modal
      -- 200 x 8.212,30 + 500 x 8.512,75 = 5.898.835,00.
      and v_realized = 229560.00
      and v_modal = 5898835.00
      and round(v_avg, 2) = 8426.91,
    format('ok=%s lembar=%s realized=%s modal=%s avg=%s',
      v_r->>'ok', v_lembar, v_realized, v_modal, v_avg));

  -- Kembalikan harga beli pertama ke 8.000 agar T4 sesuai §11.4.
  perform public.rpc_transaksi_simpan(
    p_id => v_buy, p_tanggal => '2025-01-06', p_kode => 'BBRI',
    p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000101',
    p_lembar => 500, p_harga => 8000, p_fee_pct => 0.0015);
end;
$$;

-- ============================================================
-- T4 — Hapus jual T1
-- ============================================================
do $$
declare
  v_sell uuid;
  v_r jsonb;
  v_lembar integer;
  v_realized numeric;
  v_modal numeric;
  v_avg numeric;
  v_alloc integer;
begin
  select id into v_sell
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000001'
    and tipe = 'jual';

  v_r := public.rpc_transaksi_hapus(v_sell);

  select lembar, realized_pl, total_modal_beli, avg_cost
    into v_lembar, v_realized, v_modal, v_avg
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000001'
    and sekuritas_id = '00000000-0000-0000-0000-000000000101'
    and kode_saham = 'BBRI';

  select count(*) into v_alloc
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000001';

  perform pg_temp.tc_report(
    'T4', 'Hapus jual T1 (semua lot kembali)',
    v_r->>'ok' = 'true'
      and v_lembar = 1000
      and v_realized = 0
      and v_modal = 8262375.00
      and v_avg = 8262.3750
      and v_alloc = 0,
    format('ok=%s lembar=%s realized=%s modal=%s avg=%s alokasi=%s',
      v_r->>'ok', v_lembar, v_realized, v_modal, v_avg, v_alloc));
end;
$$;

-- ============================================================
-- T5 — Split 1:5 (TLKM)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000005', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000005', 't5@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000501',
        '00000000-0000-0000-0000-000000000005',
        'Broker T5', 0.0015, 0.0025);

do $$
declare
  v_buy jsonb;
  v_split jsonb;
  v_jual jsonb;
  v_l1 integer;
  v_m1 numeric;
  v_l2 integer;
  v_m2 numeric;
  v_avg2 numeric;
  v_l3 integer;
  v_m3 numeric;
  v_r3 numeric;
  v_alloc_lembar integer;
  v_alloc_modal numeric;
  v_alloc_realized numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-03', p_kode => 'TLKM', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000501',
    p_lembar => 200, p_harga => 10000, p_fee_pct => 0.0015);

  select lembar, total_modal_beli into v_l1, v_m1
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000005'
    and sekuritas_id = '00000000-0000-0000-0000-000000000501'
    and kode_saham = 'TLKM';

  v_split := public.rpc_aksi_korporasi_simpan(
    p_kode => 'TLKM', p_jenis => 'split', p_tanggal => '2025-02-10',
    p_rasio_lama => 1, p_rasio_baru => 5);

  select lembar, total_modal_beli, avg_cost into v_l2, v_m2, v_avg2
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000005'
    and sekuritas_id = '00000000-0000-0000-0000-000000000501'
    and kode_saham = 'TLKM';

  v_jual := public.rpc_transaksi_simpan(
    p_tanggal => '2025-02-15', p_kode => 'TLKM', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000501',
    p_lembar => 1000, p_harga => 9500, p_fee_pct => 0.0025);

  select lembar, total_modal_beli, realized_pl into v_l3, v_m3, v_r3
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000005'
    and sekuritas_id = '00000000-0000-0000-0000-000000000501'
    and kode_saham = 'TLKM';

  select lembar_dialokasikan, modal_keluar, realized_pl
    into v_alloc_lembar, v_alloc_modal, v_alloc_realized
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000005'
    and trx_jual_id = (v_jual->>'id')::uuid;

  perform pg_temp.tc_report(
    'T5', 'Split 1:5 (modal tetap, jual realized 7.473.250)',
    v_buy->>'ok' = 'true' and v_split->>'ok' = 'true' and v_jual->>'ok' = 'true'
      and v_l1 = 200 and v_m1 = 2003000.00
      and v_l2 = 1000 and v_m2 = 2003000.00 and v_m2 = v_m1 and v_avg2 = 2003.00
      and v_l3 = 0 and v_m3 = 0 and v_r3 = 7473250.00
      and v_alloc_lembar = 1000 and v_alloc_modal = 2003000.00
      and v_alloc_realized = 7473250.00,
    format('beli=%s/%s split=%s/%s jual=%s/%s realized=%s',
      v_l1, v_m1, v_l2, v_m2, v_l3, v_m3, v_r3));
end;
$$;

-- ============================================================
-- T6 — Dividen tunai (tidak mengubah lot, kas +45.000)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000006', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000006', 't6@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000601',
        '00000000-0000-0000-0000-000000000006',
        'Broker T6', 0, 0);
insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values
  ('00000000-0000-0000-0000-000000000006',
   '00000000-0000-0000-0000-000000000601',
   '2025-02-28', 'setoran', 'masuk', 10000000, 'Modal awal T6');

do $$
declare
  v_buy jsonb;
  v_div jsonb;
  v_bruto numeric;
  v_bersih numeric;
  v_kas_before numeric;
  v_kas_after numeric;
  v_kas_div numeric;
  v_lembar integer;
  v_modal numeric;
  v_avg numeric;
  v_realized numeric;
  v_lots integer;
begin
  v_kas_before := public.fn_saldo_kas(
    '00000000-0000-0000-0000-000000000006', null, '2025-03-31');

  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-03-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000601',
    p_lembar => 1000, p_harga => 1000, p_fee_pct => 0);

  v_div := public.rpc_dividen_simpan(
    p_sekuritas_id => '00000000-0000-0000-0000-000000000601',
    p_kode => 'BBRI', p_tipe => 'tunai',
    p_tanggal_ex => '2025-03-10', p_tanggal_bayar => '2025-03-20',
    p_jumlah_per_lembar => 50, p_pajak_pct => 0.10);

  select total_bruto, total_bersih into v_bruto, v_bersih
  from public.dividen
  where id = (v_div->>'id')::uuid;

  select amount into v_kas_div
  from public.v_cash_ledger
  where user_id = '00000000-0000-0000-0000-000000000006'
    and sumber = 'dividen'
    and referensi_id = (v_div->>'id')::uuid;

  v_kas_after := public.fn_saldo_kas(
    '00000000-0000-0000-0000-000000000006', null, '2025-03-31');

  select lembar, total_modal_beli, avg_cost, realized_pl
    into v_lembar, v_modal, v_avg, v_realized
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000006'
    and sekuritas_id = '00000000-0000-0000-0000-000000000601'
    and kode_saham = 'BBRI';

  select count(*) into v_lots
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000006';

  perform pg_temp.tc_report(
    'T6', 'Dividen tunai (bruto 50.000, net 45.000, lot tetap)',
    v_buy->>'ok' = 'true' and v_div->>'ok' = 'true'
      and v_bruto = 50000.00 and v_bersih = 45000.00
      and v_kas_div = 45000.00
      -- beli 1.000 @1.000 (fee 0) lalu terima dividen net 45.000
      and v_kas_after = v_kas_before - 1000000.00 + 45000.00
      and v_lembar = 1000 and v_modal = 1000000.00
      and v_avg = 1000.0000 and v_realized = 0 and v_lots = 1,
    format('bruto=%s net=%s kas=%s->%s lot=%s/%s avg=%s',
      v_bruto, v_bersih, v_kas_before, v_kas_after, v_lembar, v_lots, v_avg));
end;
$$;

-- ============================================================
-- T7 — Dividen saham (bonus 1:10, lot baru cost 0)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000007', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000007', 't7@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000701',
        '00000000-0000-0000-0000-000000000007',
        'Broker T7', 0, 0);

do $$
declare
  v_buy jsonb;
  v_div jsonb;
  v_lembar integer;
  v_modal numeric;
  v_avg numeric;
  v_realized numeric;
  v_bonus_count integer;
  v_bonus_lembar integer;
  v_bonus_modal numeric;
  v_bonus_harga numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-04-01', p_kode => 'TLKM', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000701',
    p_lembar => 1000, p_harga => 1000, p_fee_pct => 0);

  v_div := public.rpc_dividen_simpan(
    p_sekuritas_id => '00000000-0000-0000-0000-000000000701',
    p_kode => 'TLKM', p_tipe => 'saham',
    p_tanggal_ex => '2025-04-05', p_tanggal_bayar => '2025-04-15',
    p_lembar_tambahan => 100, p_pajak_pct => 0);

  select lembar, total_modal_beli, avg_cost, realized_pl
    into v_lembar, v_modal, v_avg, v_realized
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000007'
    and sekuritas_id = '00000000-0000-0000-0000-000000000701'
    and kode_saham = 'TLKM';

  select count(*), coalesce(sum(lembar_sisa), 0)::integer,
         coalesce(sum(modal_sisa), 0)::numeric, min(harga_net)
    into v_bonus_count, v_bonus_lembar, v_bonus_modal, v_bonus_harga
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000007'
    and sumber = 'dividen_saham';

  perform pg_temp.tc_report(
    'T7', 'Dividen saham (lot 11, modal tetap, avg 909,09, lot bonus 0)',
    v_buy->>'ok' = 'true' and v_div->>'ok' = 'true'
      and v_lembar = 1100 and v_modal = 1000000.00
      and round(v_avg, 2) = 909.09 and v_realized = 0
      and v_bonus_count = 1 and v_bonus_lembar = 100
      and v_bonus_modal = 0 and v_bonus_harga = 0,
    format('lembar=%s modal=%s avg=%s bonus=%s lot %s lembar modal=%s harga=%s',
      v_lembar, v_modal, v_avg, v_bonus_count, v_bonus_lembar,
      v_bonus_modal, v_bonus_harga));
end;
$$;

-- ============================================================
-- T8 — Snapshot idempoten
-- ============================================================
do $$
declare
  v_count1 integer;
  v_total1 numeric;
  v_count2 integer;
  v_total2 numeric;
  v_dup boolean := false;
  v_total_rows integer;
begin
  perform public.fn_snapshot_harian('2025-04-20');

  select count(*), coalesce(sum(total), 0)
    into v_count1, v_total1
  from public.snapshot_portofolio
  where user_id = '00000000-0000-0000-0000-000000000007'
    and tanggal = '2025-04-20';

  perform public.fn_snapshot_harian('2025-04-20');

  select count(*), coalesce(sum(total), 0)
    into v_count2, v_total2
  from public.snapshot_portofolio
  where user_id = '00000000-0000-0000-0000-000000000007'
    and tanggal = '2025-04-20';

  begin
    insert into public.snapshot_portofolio
      (user_id, sekuritas_id, tanggal, nilai_porto, nilai_kas)
    values
      ('00000000-0000-0000-0000-000000000007', null, '2025-04-20', 1, 0);
  exception when unique_violation then
    v_dup := true;
  end;

  select count(*) into v_total_rows
  from public.snapshot_portofolio
  where user_id = '00000000-0000-0000-0000-000000000007'
    and tanggal = '2025-04-20'
    and sekuritas_id is null;

  perform pg_temp.tc_report(
    'T8', 'Snapshot idempoten (tanpa duplikat, unique nulls not distinct)',
    v_count1 = v_count2 and v_total1 = v_total2
      and v_count1 = 2 and v_total_rows = 1 and v_dup,
    format('run1=%s/%s run2=%s/%s total_rows=%s dup_ditolak=%s',
      v_count1, v_total1, v_count2, v_total2, v_total_rows, v_dup));
end;
$$;

-- ============================================================
-- T9 — Backdated + seq FIFO (tanggal, seq)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000009', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000009', 't9@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000901',
        '00000000-0000-0000-0000-000000000009',
        'Broker T9', 0, 0);

do $$
declare
  v_b1 jsonb;
  v_b2 jsonb;
  v_j jsonb;
  v_b3 jsonb;
  v_lembar integer;
  v_realized numeric;
  v_modal numeric;
  v_alloc_lembar integer;
  v_alloc_harga_beli numeric;
  v_alloc_realized numeric;
  v_urut text;
begin
  v_b1 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-05-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000901',
    p_lembar => 500, p_harga => 100, p_fee_pct => 0);
  v_b2 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-05-02', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000901',
    p_lembar => 500, p_harga => 110, p_fee_pct => 0);
  v_j := public.rpc_transaksi_simpan(
    p_tanggal => '2025-05-03', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000901',
    p_lembar => 300, p_harga => 120, p_fee_pct => 0);
  -- Backdated: disisipkan setelah jual, tanggal sama dengan beli pertama.
  v_b3 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-05-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000901',
    p_lembar => 500, p_harga => 90, p_fee_pct => 0);

  select lembar, realized_pl, total_modal_beli
    into v_lembar, v_realized, v_modal
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000009'
    and sekuritas_id = '00000000-0000-0000-0000-000000000901'
    and kode_saham = 'BBRI';

  select lembar_dialokasikan, harga_beli_net, realized_pl
    into v_alloc_lembar, v_alloc_harga_beli, v_alloc_realized
  from public.jual_lot_allocations
  where user_id = '00000000-0000-0000-0000-000000000009'
    and trx_jual_id = (v_j->>'id')::uuid;

  select string_agg(
           lembar_sisa::text || '@' || harga_net::text,
           ',' order by tanggal_beli, sumber_prioritas, sumber_seq
         )
    into v_urut
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000009'
    and kode_saham = 'BBRI'
    and lembar_sisa > 0;

  perform pg_temp.tc_report(
    'T9', 'Backdated + seq: FIFO (tanggal, seq)',
    v_b1->>'ok' = 'true' and v_b2->>'ok' = 'true'
      and v_j->>'ok' = 'true' and v_b3->>'ok' = 'true'
      and v_lembar = 1200 and v_realized = 6000.00 and v_modal = 120000.00
      and v_alloc_lembar = 300 and v_alloc_harga_beli = 100
      and v_alloc_realized = 6000.00
      and v_urut = '200@100.0000,500@90.0000,500@110.0000',
    format('lembar=%s realized=%s modal=%s alokasi=%s@%s urut=%s',
      v_lembar, v_realized, v_modal, v_alloc_lembar,
      v_alloc_harga_beli, v_urut));
end;
$$;

-- ============================================================
-- T10 — Skor disiplin 77,00 (dan 81,00 untuk 5/5 tepat waktu)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000010', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000010', 't10@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000110',
        '00000000-0000-0000-0000-000000000010',
        'Broker T10', 0, 0);

do $$
declare
  v_codes text[] := array['BBCA', 'BBRI', 'BMRI', 'BBNI', 'TLKM'];
  v_code text;
  v_buy jsonb;
  v_ren jsonb;
  v_sell jsonb;
  v_ren_ids uuid[] := array[]::uuid[];
  v_sell_ids uuid[] := array[]::uuid[];
  v_idx integer := 0;
  v_harga numeric;
  v_alasan text;
  v_res jsonb;
  v_res81 jsonb;
  v_ok boolean;
begin
  foreach v_code in array v_codes loop
    v_idx := v_idx + 1;

    v_buy := public.rpc_transaksi_simpan(
      p_tanggal => '2025-01-06', p_kode => v_code, p_tipe => 'beli',
      p_sekuritas_id => '00000000-0000-0000-0000-000000000110',
      p_lembar => 1000, p_harga => 1000, p_fee_pct => 0);
    if v_buy->>'ok' <> 'true' then
      raise exception 'fixture T10 beli % gagal: %', v_code, v_buy;
    end if;

    v_ren := public.rpc_rencana_simpan(
      p_sekuritas_id => '00000000-0000-0000-0000-000000000110',
      p_kode => v_code, p_arah => 'jual',
      p_alasan => 'Rencana jual ' || v_code || ' untuk evaluasi disiplin.',
      p_harga_rencana => 1000, p_target_jual => 1200,
      p_stop_loss => 900, p_lembar_rencana => 1000,
      p_tanggal_buat => '2025-01-07');
    if v_ren->>'ok' <> 'true' then
      raise exception 'fixture T10 rencana % gagal: %', v_code, v_ren;
    end if;
    v_ren_ids := array_append(v_ren_ids, (v_ren->>'id')::uuid);

    if v_code = 'TLKM' then
      v_harga := 1300;      -- di luar rentang stop-target: tidak patuh
      v_alasan := null;     -- tanpa alasan: mengurangi kelengkapan alasan
    else
      v_harga := 1100;      -- di dalam rentang 900..1200: patuh
      v_alasan := 'ambil_untung';
    end if;

    v_sell := public.rpc_transaksi_simpan(
      p_tanggal => (date '2025-02-03' + (v_idx - 1))::date,
      p_kode => v_code, p_tipe => 'jual',
      p_sekuritas_id => '00000000-0000-0000-0000-000000000110',
      p_lembar => 100, p_harga => v_harga, p_fee_pct => 0,
      p_alasan_kategori => v_alasan,
      p_rencana_id => v_ren_ids[v_idx]);
    if v_sell->>'ok' <> 'true' then
      raise exception 'fixture T10 jual % gagal: %', v_code, v_sell;
    end if;
    v_sell_ids := array_append(v_sell_ids, (v_sell->>'id')::uuid);
  end loop;

  -- 4 dari 5 dicatat tepat waktu; TLKM terlambat jauh (>1 hari bursa).
  update public.transaksi
  set created_at = case id
    when v_sell_ids[1] then '2025-02-03 10:00:00+07'::timestamptz
    when v_sell_ids[2] then '2025-02-04 10:00:00+07'::timestamptz
    when v_sell_ids[3] then '2025-02-05 10:00:00+07'::timestamptz
    when v_sell_ids[4] then '2025-02-06 10:00:00+07'::timestamptz
    when v_sell_ids[5] then '2025-02-17 10:00:00+07'::timestamptz
  end
  where id = any(v_sell_ids);

  -- 2 rencana selesai di periode; 1 dievaluasi, 1 tanpa evaluasi_akhir.
  v_res := public.rpc_evaluasi_rencana(
    p_rencana_id => v_ren_ids[1], p_status => 'tercapai',
    p_evaluasi => 'Target tercapai sesuai rentang rencana jual.');
  if v_res->>'ok' <> 'true' then
    raise exception 'fixture T10 evaluasi 1 gagal: %', v_res;
  end if;
  v_res := public.rpc_evaluasi_rencana(
    p_rencana_id => v_ren_ids[2], p_status => 'batal',
    p_evaluasi => 'Rencana dibatalkan karena kondisi berubah.');
  if v_res->>'ok' <> 'true' then
    raise exception 'fixture T10 evaluasi 2 gagal: %', v_res;
  end if;

  -- Atur tanggal update ke periode uji (trigger updated_at dinonaktifkan
  -- sementara hanya untuk fixture tanggal).
  execute 'alter table public.rencana_trading disable trigger trg_rencana_updated';
  update public.rencana_trading
  set updated_at = '2025-02-10 10:00:00+07'::timestamptz,
      evaluasi_akhir = null
  where id = v_ren_ids[2];
  update public.rencana_trading
  set updated_at = '2025-02-10 10:00:00+07'::timestamptz
  where id = v_ren_ids[1];
  execute 'alter table public.rencana_trading enable trigger trg_rencana_updated';

  v_res := public.rpc_skor_disiplin(
    p_mulai => '2025-02-01', p_sampai => '2025-02-28');

  v_ok := (v_res->>'skor')::numeric = 77.00
    and v_res->>'level' = 'Terlatih'
    and v_res->>'confidence' = 'medium'
    and (v_res->>'sample_size')::integer = 5
    and (v_res #>> '{komponen,kepatuhan_rencana,poin}')::numeric = 32
    and (v_res #>> '{komponen,kelengkapan_alasan,poin}')::numeric = 24
    and (v_res #>> '{komponen,ketepatan_mencatat,poin}')::numeric = 16
    and (v_res #>> '{komponen,evaluasi_rencana,poin}')::numeric = 5;

  perform pg_temp.tc_report(
    'T10', 'Skor disiplin 77,00 (4/5 rencana, alasan, tepat waktu; 1/2 evaluasi)',
    v_ok, v_res::text);

  -- Skenario 5/5 tepat waktu -> 81,00 (kanonik §18.12.1).
  update public.transaksi
  set created_at = '2025-02-10 10:00:00+07'::timestamptz
  where id = v_sell_ids[5];

  v_res81 := public.rpc_skor_disiplin(
    p_mulai => '2025-02-01', p_sampai => '2025-02-28');

  perform pg_temp.tc_report(
    'T10b', 'Skor disiplin 81,00 saat 5/5 tepat waktu',
    (v_res81->>'skor')::numeric = 81.00, v_res81::text);
end;
$$;

-- ============================================================
-- T13 — Concurrency: dua jual 4 lot dari 5 lot
-- PGlite satu koneksi mengeksekusi berurutan; lock advisory
-- pada fn_replay_core yang membuat dua sesi nyata terserialisasi.
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000013', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000013', 't13@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000113',
        '00000000-0000-0000-0000-000000000013',
        'Broker T13', 0, 0);

do $$
declare
  v_buy jsonb;
  v_j1 jsonb;
  v_j2 jsonb;
  v_lembar integer;
  v_min integer;
  v_max_over integer;
  v_jual_ok integer;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-06-01', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000113',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  v_j1 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-06-02', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000113',
    p_lembar => 400, p_harga => 1100, p_fee_pct => 0,
    p_client_request_id => 't13-jual-1');

  v_j2 := public.rpc_transaksi_simpan(
    p_tanggal => '2025-06-02', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000113',
    p_lembar => 400, p_harga => 1100, p_fee_pct => 0,
    p_client_request_id => 't13-jual-2');

  select lembar into v_lembar
  from public.posisi_saham
  where user_id = '00000000-0000-0000-0000-000000000013'
    and sekuritas_id = '00000000-0000-0000-0000-000000000113'
    and kode_saham = 'BBRI';

  select coalesce(min(lembar_sisa), 0),
         count(*) filter (where lembar_sisa < 0 or lembar_sisa > lembar_awal or modal_sisa < 0)
    into v_min, v_max_over
  from public.posisi_lots
  where user_id = '00000000-0000-0000-0000-000000000013';

  select count(*) into v_jual_ok
  from public.transaksi
  where user_id = '00000000-0000-0000-0000-000000000013'
    and tipe = 'jual';

  perform pg_temp.tc_report(
    'T13', 'Concurrency dua jual 4 lot dari 5 lot (satu sukses, satu gagal)',
    v_buy->>'ok' = 'true'
      and v_j1->>'ok' = 'true'
      and v_j2->>'ok' = 'false'
      and v_j2->>'error_code' = 'OVERSELL'
      and v_lembar = 100 and v_min >= 0 and v_max_over = 0 and v_jual_ok = 1,
    format('j1=%s j2=%s lembar=%s min=%s lot_neg=%s jual_ok=%s',
      v_j1->>'ok', v_j2->>'ok', v_lembar, v_min, v_max_over, v_jual_ok));
end;
$$;

-- ============================================================
-- T14 — Cash ledger (kas 9.728.700, modal 10.000.000)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000014', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000014', 't14@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000114',
        '00000000-0000-0000-0000-000000000014',
        'Broker T14', 0.0015, 0.0025);
insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values
  ('00000000-0000-0000-0000-000000000014',
   '00000000-0000-0000-0000-000000000114',
   '2025-03-01', 'setoran', 'masuk', 10000000, 'Modal awal T14');

do $$
declare
  v_buy jsonb;
  v_jual jsonb;
  v_div jsonb;
  v_kas numeric;
  v_kas_view numeric;
  v_modal_disetor numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-03-02', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000114',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0.0015);
  v_jual := public.rpc_transaksi_simpan(
    p_tanggal => '2025-03-05', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000114',
    p_lembar => 200, p_harga => 1100, p_fee_pct => 0.0025);
  v_div := public.rpc_dividen_simpan(
    p_sekuritas_id => '00000000-0000-0000-0000-000000000114',
    p_kode => 'BBRI', p_tipe => 'tunai',
    p_tanggal_ex => '2025-03-10', p_tanggal_bayar => '2025-03-20',
    p_jumlah_per_lembar => 20, p_pajak_pct => 0.10,
    p_total_bruto => 11111.11, p_total_bersih => 10000);

  v_kas := public.fn_saldo_kas(
    '00000000-0000-0000-0000-000000000014', null, '2025-12-31');
  select coalesce(sum(amount), 0) into v_kas_view
  from public.v_cash_ledger
  where user_id = '00000000-0000-0000-0000-000000000014'
    and tanggal <= '2025-12-31';
  select modal_disetor_cache into v_modal_disetor
  from public.profiles
  where user_id = '00000000-0000-0000-0000-000000000014';

  perform pg_temp.tc_report(
    'T14', 'Cash ledger: kas 9.728.700, modal disetor 10.000.000',
    v_buy->>'ok' = 'true' and v_jual->>'ok' = 'true' and v_div->>'ok' = 'true'
      and v_kas = 9728700.00
      and v_kas_view = v_kas
      and v_modal_disetor = 10000000.00,
    format('kas=%s view=%s modal_disetor=%s', v_kas, v_kas_view, v_modal_disetor));
end;
$$;

-- ============================================================
-- T15 — TWR: V0=100jt, V1=110jt, setoran 100jt, V2=210jt
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000015', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000015', 't15@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000115',
        '00000000-0000-0000-0000-000000000015',
        'Broker T15', 0, 0);
insert into public.snapshot_portofolio
  (user_id, sekuritas_id, tanggal, nilai_porto, nilai_kas, sumber_harga)
values
  ('00000000-0000-0000-0000-000000000015', null, '2025-01-01', 100000000, 0, 'eod'),
  ('00000000-0000-0000-0000-000000000015', null, '2025-01-02', 110000000, 0, 'eod'),
  ('00000000-0000-0000-0000-000000000015', null, '2025-01-03', 110000000, 100000000, 'eod');
insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values
  ('00000000-0000-0000-0000-000000000015',
   '00000000-0000-0000-0000-000000000115',
   '2025-01-03', 'setoran', 'masuk', 100000000, 'Setoran T15');

do $$
declare
  v_rows integer;
  v_twr_d1 numeric;
  v_ret_d2 numeric;
  v_twr_d2 numeric;
begin
  select count(*),
         max(twr_pct) filter (where tanggal = '2025-01-02'),
         max(return_pct) filter (where tanggal = '2025-01-03'),
         max(twr_pct) filter (where tanggal = '2025-01-03')
    into v_rows, v_twr_d1, v_ret_d2, v_twr_d2
  from public.rpc_grafik_pertumbuhan(
    p_mulai => '2025-01-01', p_sampai => '2025-01-03', p_sekuritas_id => null);

  perform pg_temp.tc_report(
    'T15', 'TWR +10% (bukan +5%) dengan setoran di tengah periode',
    v_rows = 3 and v_twr_d1 = 10.0000
      and v_ret_d2 = 0.0000 and v_twr_d2 = 10.0000,
    format('rows=%s twr_d1=%s ret_d2=%s twr_d2=%s',
      v_rows, v_twr_d1, v_ret_d2, v_twr_d2));
end;
$$;

-- ============================================================
-- T22 — Snapshot hari libur memakai harga terakhir (bukan avg cost)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-000000000022', true);
insert into auth.users (id, email)
values ('00000000-0000-0000-0000-000000000022', 't22@test.local');
insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values ('00000000-0000-0000-0000-000000000122',
        '00000000-0000-0000-0000-000000000022',
        'Broker T22', 0, 0);
insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values
  ('00000000-0000-0000-0000-000000000022',
   '00000000-0000-0000-0000-000000000122',
   '2025-07-01', 'setoran', 'masuk', 500000, 'Modal T22');
insert into public.harga_harian
  (kode_saham, tanggal, close_price, sumber)
values
  ('TLKM', '2025-07-01', 1500, 'eod');

do $$
declare
  v_buy jsonb;
  v_porto numeric;
  v_kas numeric;
  v_sumber text;
  v_total numeric;
begin
  v_buy := public.rpc_transaksi_simpan(
    p_tanggal => '2025-07-01', p_kode => 'TLKM', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000122',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);

  -- 2025-07-05 = Sabtu, tidak ada harga exact-date. Harga terakhir
  -- 2025-07-01 (1.500) dipakai, bukan avg cost 1.000.
  perform public.fn_snapshot_user(
    '00000000-0000-0000-0000-000000000022', '2025-07-05');

  select nilai_porto, nilai_kas, sumber_harga
    into v_porto, v_kas, v_sumber
  from public.snapshot_portofolio
  where user_id = '00000000-0000-0000-0000-000000000022'
    and sekuritas_id = '00000000-0000-0000-0000-000000000122'
    and tanggal = '2025-07-05';

  select total into v_total
  from public.snapshot_portofolio
  where user_id = '00000000-0000-0000-0000-000000000022'
    and sekuritas_id is null
    and tanggal = '2025-07-05';

  perform pg_temp.tc_report(
    'T22', 'Snapshot hari libur memakai harga terakhir (bukan avg cost)',
    v_buy->>'ok' = 'true'
      and v_porto = 750000.00
      and v_kas = 0
      and v_sumber = 'eod'
      and v_total = 750000.00,
    format('nilai_porto=%s (avg cost akan 500000) kas=%s sumber=%s total=%s',
      v_porto, v_kas, v_sumber, v_total));
end;
$$;

-- ============================================================
-- Hasil (dibaca runner sebelum rollback)
-- ============================================================
select no, nama, ok, detail from test_hasil order by no;

rollback;
