-- ============================================================
-- 006_restore_roundtrip.sql
-- Jurnal Saham IDX — Personal Edition
-- Test backup/restore round-trip (SPEC v3.3 §18.11, §18.12, T51).
--
-- Skenario (meniru restore ke project kosong dalam satu database):
-- - User A punya data lengkap (profil, broker, arus dana, transaksi
--   beli/jual, harga manual, watchlist) + posisi & kas.
-- - fn_export_json_service(A) sebagai service_role.
-- - Data user A dihapus (project tujuan kosong); state sebelum
--   dihapus dicatat untuk pembanding.
-- - fn_restore_json(export, B) ke user B yang kosong sebagai service_role.
-- - fn_restore_snapshot_batch(B) membangun ulang snapshot historis.
-- - Verifikasi: jumlah baris, posisi FIFO, kas, modal disetor,
--   snapshot, rekonsiliasi, isolasi user, dan guard penolakan.
--
-- Jalankan di PGlite / database lokal dalam transaksi rollback.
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

-- ---------- Fixture user A (sumber) & user B (tujuan kosong) ----------
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000000d1', true);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'restore-a@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'restore-b@test.local');

update public.profiles
set nama = 'Pemilik Sumber'
where user_id = '00000000-0000-0000-0000-0000000000d1';

insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values (
  '00000000-0000-0000-0000-000000000d01',
  '00000000-0000-0000-0000-0000000000d1',
  'Broker Restore', 0.0015, 0.0025
);

insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values (
  '00000000-0000-0000-0000-0000000000d1',
  '00000000-0000-0000-0000-000000000d01',
  (now() at time zone 'Asia/Jakarta')::date - 8,
  'setoran', 'masuk', 10000000, 'Modal restore'
);

insert into public.harga_manual (user_id, kode_saham, tanggal, close_price)
values (
  '00000000-0000-0000-0000-0000000000d1', 'BBRI',
  (now() at time zone 'Asia/Jakarta')::date - 1, 9000
);

insert into public.watchlist (user_id, kode_saham, target_beli, catatan)
values (
  '00000000-0000-0000-0000-0000000000d1', 'BBRI', 8000, 'Pantau restore'
);

do $$
declare
  v_a uuid := '00000000-0000-0000-0000-0000000000d1';
  v_broker uuid := '00000000-0000-0000-0000-000000000d01';
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_r jsonb;
begin
  -- Tiga transaksi dengan komposisi sama seperti uji FIFO T1.
  v_r := public.rpc_transaksi_simpan(
    p_tanggal => v_today - 7, p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => v_broker,
    p_lembar => 500, p_harga => 8000, p_fee_pct => 0.0015);
  if coalesce((v_r->>'ok')::boolean, false) is false then
    raise exception 'fixture beli 1 gagal: %', v_r;
  end if;

  v_r := public.rpc_transaksi_simpan(
    p_tanggal => v_today - 6, p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => v_broker,
    p_lembar => 500, p_harga => 8500, p_fee_pct => 0.0015);
  if coalesce((v_r->>'ok')::boolean, false) is false then
    raise exception 'fixture beli 2 gagal: %', v_r;
  end if;

  v_r := public.rpc_transaksi_simpan(
    p_tanggal => v_today - 5, p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => v_broker,
    p_lembar => 300, p_harga => 9000, p_fee_pct => 0.0025);
  if coalesce((v_r->>'ok')::boolean, false) is false then
    raise exception 'fixture jual gagal: %', v_r;
  end if;
end;
$$;

-- ============================================================
-- T51 — Backup/restore round-trip lengkap
-- ============================================================
do $$
declare
  v_a uuid := '00000000-0000-0000-0000-0000000000d1';
  v_b uuid := '00000000-0000-0000-0000-0000000000d2';
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_export jsonb;
  v_restore jsonb;
  v_batch jsonb;
  v_rekon jsonb;
  v_required text[] := array[
    'profiles', 'saham', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'arus_dana', 'dividen', 'aksi_korporasi',
    'aksi_korporasi_kompensasi', 'transfer_saham', 'watchlist',
    'harga_manual', 'harga_harian', 'benchmark_ihsg', 'hari_bursa'
  ];
  v_user_tables text[] := array[
    'sekuritas', 'import_batches', 'rencana_trading', 'transaksi',
    'arus_dana', 'dividen', 'aksi_korporasi', 'aksi_korporasi_kompensasi',
    'transfer_saham', 'watchlist', 'harga_manual', 'notifikasi',
    'reminder_dismissed', 'log_perubahan'
  ];
  -- Urutan hapus mengikuti dependensi FK (anak dulu, sekuritas terakhir).
  v_cleanup_order text[] := array[
    'realized_korporasi', 'aksi_korporasi_lot_allocations',
    'jual_lot_allocations', 'transfer_lot_allocations',
    'aksi_korporasi_kompensasi', 'posisi_lots', 'posisi_saham',
    'snapshot_portofolio', 'log_perubahan', 'notifikasi',
    'reminder_dismissed', 'watchlist', 'harga_manual', 'transfer_saham',
    'aksi_korporasi', 'dividen', 'transaksi', 'arus_dana',
    'rencana_trading', 'import_batches', 'sekuritas'
  ];
  v_tbl text;
  v_n integer;
  v_exp_n integer;
  v_ok boolean := true;
  v_detail text := '';
  v_lembar_a integer; v_modal_a numeric; v_real_a numeric; v_avg_a numeric;
  v_lembar_b integer; v_modal_b numeric; v_real_b numeric; v_avg_b numeric;
  v_kas_a numeric; v_kas_b numeric;
  v_lot_a integer; v_lot_lembar_a integer; v_lot_modal_a numeric;
  v_lot_b integer; v_lot_lembar_b integer; v_lot_modal_b numeric;
  v_disetor_a numeric; v_disetor_b numeric;
  v_snap_b integer;
  v_snap_porto numeric; v_snap_kas numeric;
  v_export_ok boolean;
begin
  -- ---------- 1. Catat state sumber sebelum dihapus ----------
  select lembar, total_modal_beli, realized_pl, avg_cost
    into v_lembar_a, v_modal_a, v_real_a, v_avg_a
  from public.posisi_saham
  where user_id = v_a and kode_saham = 'BBRI';

  select count(*)::int, coalesce(sum(lembar_sisa), 0)::int,
         coalesce(sum(modal_sisa), 0)
    into v_lot_a, v_lot_lembar_a, v_lot_modal_a
  from public.posisi_lots
  where user_id = v_a;

  select coalesce(sum(amount), 0) into v_kas_a
  from public.v_cash_ledger where user_id = v_a;

  select modal_disetor_cache into v_disetor_a
  from public.profiles where user_id = v_a;

  -- ---------- 2. Export sebagai service_role ----------
  execute 'set local role service_role';
  v_export := public.fn_export_json_service(v_a);
  execute 'reset role';

  v_export_ok :=
    v_export->>'schema_version' = '3.3'
    and jsonb_typeof(v_export->'tables') = 'object'
    and jsonb_array_length(v_export->'tables'->'profiles') = 1
    and v_export->'tables'->'profiles'->0->>'user_id' = v_a::text
    and v_export->'tables'->'profiles'->0->>'nama' = 'Pemilik Sumber'
    and jsonb_array_length(v_export->'tables'->'sekuritas') = 1
    and v_export->'tables'->'sekuritas'->0->>'user_id' = v_a::text
    and jsonb_array_length(v_export->'tables'->'transaksi') = 3
    and jsonb_array_length(v_export->'tables'->'arus_dana') = 1
    and jsonb_array_length(v_export->'tables'->'watchlist') = 1
    and jsonb_array_length(v_export->'tables'->'harga_manual') = 1
    and jsonb_array_length(v_export->'tables'->'transfer_saham') = 0
    and not ((v_export->'tables') ? 'sync_log');

  foreach v_tbl in array v_required loop
    if not ((v_export->'tables') ? v_tbl) then
      v_export_ok := false;
      v_detail := v_detail || ' tabel_hilang=' || v_tbl;
    end if;
  end loop;

  -- ---------- 3. Kosongkan data sumber (simulasi project tujuan kosong) ----------
  -- Restore service_role tidak membawa klaim sub user; kosongkan klaim sesi.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('app.restore', 'on', true);
  foreach v_tbl in array v_cleanup_order loop
    execute format('delete from public.%I where user_id = $1', v_tbl)
      using v_a;
  end loop;
  delete from auth.users where id = v_a;
  perform set_config('app.restore', '', true);

  -- ---------- 4. Restore ke user B (kosong) sebagai service_role ----------
  execute 'set local role service_role';
  v_restore := public.fn_restore_json(v_export, v_b);
  execute 'reset role';

  if coalesce((v_restore->>'ok')::boolean, false) is false then
    v_ok := false;
    v_detail := v_detail || ' restore_gagal=' || coalesce(v_restore::text, 'null');
  end if;

  if v_restore->'restored'->>'transaksi' <> '3'
     or v_restore->'restored'->>'sekuritas' <> '1'
     or v_restore->'restored'->>'arus_dana' <> '1'
     or v_restore->'restored'->>'watchlist' <> '1'
     or v_restore->'restored'->>'harga_manual' <> '1'
     or v_restore->'restored'->>'profiles' <> '1' then
    v_ok := false;
    v_detail := v_detail || ' restored=' || coalesce(v_restore->>'restored', 'null');
  end if;

  if v_restore->>'snapshot_usang_sejak' is distinct from (v_today - 8)::text then
    v_ok := false;
    v_detail := v_detail || ' usang=' || coalesce(v_restore->>'snapshot_usang_sejak', 'null');
  end if;

  -- ---------- 5. Snapshot historis batch ----------
  execute 'set local role service_role';
  v_batch := public.fn_restore_snapshot_batch(v_b, 365);
  execute 'reset role';

  if coalesce((v_batch->>'ok')::boolean, false) is false
     or coalesce((v_batch->>'lanjut')::boolean, true) is true
     or coalesce((v_batch->>'rebuilt')::int, 0) <> 9 then
    v_ok := false;
    v_detail := v_detail || ' batch=' || coalesce(v_batch::text, 'null');
  end if;

  -- ---------- 6. Jumlah baris & isolasi user ----------
  foreach v_tbl in array v_user_tables loop
    v_exp_n := jsonb_array_length(
      coalesce(v_export->'tables'->v_tbl, '[]'::jsonb)
    );
    execute format(
      'select count(*)::int from public.%I where user_id = $1', v_tbl
    ) into v_n using v_b;
    if v_n <> v_exp_n then
      v_ok := false;
      v_detail := v_detail || format(' %s_B=%s/%s', v_tbl, v_n, v_exp_n);
    end if;
    execute format(
      'select count(*)::int from public.%I where user_id <> $1', v_tbl
    ) into v_n using v_b;
    if v_n <> 0 then
      v_ok := false;
      v_detail := v_detail || format(' %s_lintas_user=%s', v_tbl, v_n);
    end if;
  end loop;

  if exists (select 1 from auth.users where id = v_a) then
    v_ok := false;
    v_detail := v_detail || ' user_A_masih_ada';
  end if;

  -- ---------- 7. Posisi FIFO identik dengan state sumber ----------
  select lembar, total_modal_beli, realized_pl, avg_cost
    into v_lembar_b, v_modal_b, v_real_b, v_avg_b
  from public.posisi_saham
  where user_id = v_b and kode_saham = 'BBRI';

  if v_lembar_b is distinct from v_lembar_a
     or v_modal_b is distinct from v_modal_a
     or v_real_b is distinct from v_real_a
     or v_avg_b is distinct from v_avg_a
     or v_lembar_b <> 700
     or v_modal_b <> 5858775.00
     or v_real_b <> 289650.00
     or round(v_avg_b, 2) <> 8369.68 then
    v_ok := false;
    v_detail := v_detail || format(
      ' posisi_B=(%s,%s,%s,%s) posisi_A=(%s,%s,%s,%s)',
      v_lembar_b, v_modal_b, v_real_b, v_avg_b,
      v_lembar_a, v_modal_a, v_real_a, v_avg_a
    );
  end if;

  select count(*)::int, coalesce(sum(lembar_sisa), 0)::int,
         coalesce(sum(modal_sisa), 0)
    into v_lot_b, v_lot_lembar_b, v_lot_modal_b
  from public.posisi_lots
  where user_id = v_b;

  if v_lot_b <> 2 or v_lot_lembar_b <> 700 or v_lot_modal_b <> 5858775.00
     or v_lot_b <> v_lot_a or v_lot_lembar_b <> v_lot_lembar_a
     or v_lot_modal_b <> v_lot_modal_a then
    v_ok := false;
    v_detail := v_detail || format(
      ' lot_B=(%s,%s,%s) lot_A=(%s,%s,%s)',
      v_lot_b, v_lot_lembar_b, v_lot_modal_b,
      v_lot_a, v_lot_lembar_a, v_lot_modal_a
    );
  end if;

  -- ---------- 8. Kas & modal disetor ----------
  select coalesce(sum(amount), 0) into v_kas_b
  from public.v_cash_ledger where user_id = v_b;

  select modal_disetor_cache into v_disetor_b
  from public.profiles where user_id = v_b;

  if v_kas_a is distinct from v_kas_b
     or v_kas_b <> 4430875.00
     or v_disetor_a is distinct from v_disetor_b
     or v_disetor_b <> 10000000.00 then
    v_ok := false;
    v_detail := v_detail || format(
      ' kas_A=%s kas_B=%s disetor_A=%s disetor_B=%s',
      v_kas_a, v_kas_b, v_disetor_a, v_disetor_b
    );
  end if;

  -- ---------- 9. Snapshot total hari ini hasil rebuild ----------
  select count(*)::int into v_snap_b
  from public.snapshot_portofolio
  where user_id = v_b;

  select nilai_porto, nilai_kas
    into v_snap_porto, v_snap_kas
  from public.snapshot_portofolio
  where user_id = v_b and sekuritas_id is null and tanggal = v_today;

  if v_snap_b <= 0
     or v_snap_porto is distinct from 6300000.00
     or v_snap_kas is distinct from 4430875.00 then
    v_ok := false;
    v_detail := v_detail || format(
      ' snap=(count=%s porto=%s kas=%s)', v_snap_b, v_snap_porto, v_snap_kas
    );
  end if;

  -- ---------- 10. Rekonsiliasi user hasil restore bersih ----------
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_rekon := public.rpc_rekonsiliasi();
  perform set_config('request.jwt.claim.sub', '', true);

  if coalesce((v_rekon->>'ok')::boolean, false) is false
     or coalesce((v_rekon->>'jumlah_error')::int, -1) <> 0 then
    v_ok := false;
    v_detail := v_detail || ' rekon=' || coalesce(v_rekon::text, 'null');
  end if;

  perform pg_temp.tc_report(
    'T51',
    'Backup/restore round-trip: export → kosongkan sumber → restore → snapshot → verifikasi',
    v_ok and v_export_ok,
    format('export_ok=%s%s', v_export_ok,
      case when v_detail = '' then '' else ' detail=' || v_detail end)
  );
end;
$$;

-- ============================================================
-- T51b — Guard restore: null, tabel wajib hilang, versi salah,
--         target tidak kosong
-- ============================================================
do $$
declare
  v_a uuid := '00000000-0000-0000-0000-0000000000d1';
  v_b uuid := '00000000-0000-0000-0000-0000000000d2';
  v_export jsonb;
  v_hasil jsonb;
  v_null_ok boolean := false;
  v_missing_ok boolean := false;
  v_version_ok boolean := false;
  v_conflict_ok boolean := false;
  v_detail text := '';
begin
  execute 'set local role service_role';
  -- Export user B (sudah berisi hasil restore T51) untuk menguji guard.
  v_export := public.fn_export_json_service(v_b);

  begin
    v_hasil := public.fn_restore_json(v_export, null);
  exception when others then
    v_null_ok := sqlstate = '22023'
      and sqlerrm like 'VALIDATION_ERROR:%';
    v_detail := v_detail || ' null=' || sqlstate;
  end;

  begin
    v_hasil := public.fn_restore_json(
      jsonb_set(
        v_export, '{tables}',
        (v_export->'tables') - 'transaksi'
      ),
      v_b
    );
  exception when others then
    v_missing_ok := sqlstate = '22023'
      and sqlerrm like 'VALIDATION_ERROR:%';
    v_detail := v_detail || ' missing=' || sqlstate;
  end;

  begin
    v_hasil := public.fn_restore_json(
      jsonb_set(v_export, '{schema_version}', to_jsonb('3.2'::text)),
      v_b
    );
  exception when others then
    v_version_ok := sqlstate = '22023'
      and sqlerrm like 'VALIDATION_ERROR:%';
    v_detail := v_detail || ' version=' || sqlstate;
  end;

  begin
    v_hasil := public.fn_restore_json(v_export, v_b);
  exception when others then
    v_conflict_ok := sqlstate = '23505'
      and sqlerrm like 'CONFLICT:%';
    v_detail := v_detail || ' conflict=' || sqlstate;
  end;

  execute 'reset role';

  perform pg_temp.tc_report(
    'T51b',
    'Guard restore menolak p_user null, tabel wajib hilang, versi salah, target terisi',
    v_null_ok and v_missing_ok and v_version_ok and v_conflict_ok,
    v_detail
  );
end;
$$;

select no, nama, ok, detail from test_hasil order by no;

rollback;
