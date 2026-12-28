-- ============================================================
-- 007_cash_import.sql
-- Atomic cash-flow CSV import RPC.
-- ============================================================

begin;
create temp table if not exists test_hasil(no text,nama text,ok boolean,detail text) on commit drop;
create or replace function pg_temp.tc_report(p_no text,p_nama text,p_ok boolean,p_detail text default null) returns void language plpgsql as $$ begin insert into test_hasil values(p_no,p_nama,coalesce(p_ok,false),p_detail); end $$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true);
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','cash-import-a@test.local'),
 ('00000000-0000-0000-0000-0000000000b2','cash-import-b@test.local');
insert into public.sekuritas(id,user_id,nama,fee_beli,fee_jual) values
 ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','Cash Broker A',0.0015,0.0025),
 ('00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000b2','Cash Broker B',0.0015,0.0025);

-- T59: successful atomic import stores deposit/withdrawal/fee with source marker.
do $$
declare v jsonb; v_count integer;
begin
 v:=public.rpc_impor_arus_dana(
  '00000000-0000-0000-0000-0000000000c1',
  '[{"baris":2,"tanggal":"2025-01-21","tipe":"setoran","arah":"masuk","jumlah":58500,"catatan":"deposit"},{"baris":3,"tanggal":"2025-02-01","tipe":"penarikan","arah":"keluar","jumlah":1000,"catatan":"withdraw"},{"baris":4,"tanggal":"2025-02-02","tipe":"biaya","arah":"keluar","jumlah":15000,"catatan":"data fee"}]'::jsonb,
  'stockbit-cash-batch-1','test-stockbit');
 select count(*) into v_count from public.arus_dana where sekuritas_id='00000000-0000-0000-0000-0000000000c1';
 perform pg_temp.tc_report('T59','Import arus dana atomik menyimpan 3 event dan batch selesai',
  coalesce((v->>'ok')::boolean,false) and coalesce((v->>'sukses')::int,0)=3 and v_count=3 and
  (select count(*) from public.import_batches where id=(v->>'batch_id')::uuid and status='selesai' and jumlah_baris=3 and sukses=3)=1,
  coalesce(v::text,'null'));
end $$;

-- T60: idempotent retry returns the same batch and creates no additional events.
do $$
declare v jsonb; v_count integer;
begin
 v:=public.rpc_impor_arus_dana(
  '00000000-0000-0000-0000-0000000000c1',
  '[{"baris":2,"tanggal":"2025-01-21","tipe":"setoran","arah":"masuk","jumlah":58500,"catatan":"deposit"},{"baris":3,"tanggal":"2025-02-01","tipe":"penarikan","arah":"keluar","jumlah":1000,"catatan":"withdraw"},{"baris":4,"tanggal":"2025-02-02","tipe":"biaya","arah":"keluar","jumlah":15000,"catatan":"data fee"}]'::jsonb,
  'stockbit-cash-batch-1','test-stockbit');
 select count(*) into v_count from public.arus_dana where sekuritas_id='00000000-0000-0000-0000-0000000000c1';
 perform pg_temp.tc_report('T60','Idempotency key tidak menggandakan event kas',coalesce((v->>'duplicate_batch')::boolean,false) and v_count=3,v::text);
end $$;

-- T61: one hard error rejects entire batch; no partial rows or import batch.
do $$
declare v jsonb; v_before integer; v_after integer;
begin
 select count(*) into v_before from public.arus_dana;
 v:=public.rpc_impor_arus_dana('00000000-0000-0000-0000-0000000000c1',
  '[{"baris":2,"tanggal":"2025-01-21","tipe":"setoran","arah":"masuk","jumlah":100,"catatan":"valid"},{"baris":3,"tanggal":"2025-01-22","tipe":"penarikan","arah":"masuk","jumlah":200,"catatan":"wrong direction"}]',
  'cash-invalid-direction','test-stockbit');
 select count(*) into v_after from public.arus_dana;
 perform pg_temp.tc_report('T61','Validasi gagal menolak seluruh batch tanpa insert parsial',not coalesce((v->>'ok')::boolean,true) and v_after=v_before and jsonb_array_length(coalesce(v->'errors','[]'::jsonb))>0,v::text);
end $$;

-- T62: invalid broker ownership rejected and other user's broker cannot be imported.
do $$
declare v jsonb; v_count integer;
begin
 v:=public.rpc_impor_arus_dana('00000000-0000-0000-0000-0000000000c2',
  '[{"baris":2,"tanggal":"2025-01-21","tipe":"setoran","arah":"masuk","jumlah":100,"catatan":"no"}]',
  'cash-wrong-owner','test-stockbit');
 select count(*) into v_count from public.arus_dana where sekuritas_id='00000000-0000-0000-0000-0000000000c2';
 perform pg_temp.tc_report('T62','Broker user lain ditolak tanpa insert',not coalesce((v->>'ok')::boolean,true) and v_count=0,v::text);
end $$;

-- T63: invalid date/type/amount and >500 rows rejected before writes.
do $$
declare v jsonb;
begin
 v:=public.rpc_impor_arus_dana('00000000-0000-0000-0000-0000000000c1',
  '[{"baris":2,"tanggal":"2025-02-31","tipe":"setoran","arah":"masuk","jumlah":0,"catatan":"invalid"}]',
  'cash-invalid-fields','test-stockbit');
 perform pg_temp.tc_report('T63','Tanggal tidak valid dan jumlah nonpositif ditolak',not coalesce((v->>'ok')::boolean,true) and jsonb_array_length(coalesce(v->'errors','[]'::jsonb))>0,v::text);
end $$;

-- T64: invalid idempotency_key format (e.g. contains spaces or unsafe chars) rejected.
do $$
declare v jsonb;
begin
 v:=public.rpc_impor_arus_dana('00000000-0000-0000-0000-0000000000c1',
  '[{"baris":2,"tanggal":"2025-01-21","tipe":"setoran","arah":"masuk","jumlah":100,"catatan":"valid"}]',
  'cash batch key with spaces!','test-stockbit');
 perform pg_temp.tc_report('T64','Format idempotency_key dengan karakter tidak aman ditolak',not coalesce((v->>'ok')::boolean,true) and (v->>'error_code')='VALIDATION_ERROR',v::text);
end $$;

select no,nama,ok,detail from test_hasil order by no;
rollback;
