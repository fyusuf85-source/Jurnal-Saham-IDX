-- ============================================================
-- 005_ops.sql
-- Jurnal Saham IDX — Personal Edition
-- Test operasional: cron helper (017) + backup service (018).
-- Spec v3.3 §9.3 Cron, §8.5 Backup, §12.4 Audit.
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

select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000000a1', true);
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ops-a@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'ops-b@test.local');

insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual)
values
  ('00000000-0000-0000-0000-0000000000c1',
   '00000000-0000-0000-0000-0000000000a1', 'Broker Ops A', 0.0015, 0.0025),
  ('00000000-0000-0000-0000-0000000000c2',
   '00000000-0000-0000-0000-0000000000b2', 'Broker Ops B', 0.0015, 0.0025);

-- ============================================================
-- T53 — Hak eksekusi helper cron & backup hanya service_role
-- ============================================================
do $$
declare
  v_ok boolean;
begin
  v_ok :=
    not has_function_privilege('anon', 'public.fn_cron_reminder()', 'execute')
    and not has_function_privilege('anon', 'public.fn_cron_snapshot()', 'execute')
    and not has_function_privilege('anon', 'public.fn_cron_rekonsiliasi()', 'execute')
    and not has_function_privilege('anon', 'public.fn_cron_bersih_log()', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_cron_reminder()', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_cron_snapshot()', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_cron_rekonsiliasi()', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_cron_bersih_log()', 'execute')
    and not has_function_privilege('anon', 'public.fn_export_json_service(uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.fn_export_json_service(uuid)', 'execute')
    and has_function_privilege('service_role', 'public.fn_cron_reminder()', 'execute')
    and has_function_privilege('service_role', 'public.fn_cron_snapshot()', 'execute')
    and has_function_privilege('service_role', 'public.fn_cron_rekonsiliasi()', 'execute')
    and has_function_privilege('service_role', 'public.fn_cron_bersih_log()', 'execute')
    and has_function_privilege('service_role', 'public.fn_export_json_service(uuid)', 'execute');

  perform pg_temp.tc_report(
    'T53', 'Cron & export service hanya dapat dieksekusi service_role',
    v_ok,
    'grant fn_cron_* / fn_export_json_service'
  );
end;
$$;

-- ============================================================
-- T54 — Cron reminder & snapshot skip hari libur + catat sync_log
-- ============================================================
do $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_rem jsonb;
  v_snap jsonb;
  v_log_rem integer;
  v_log_snap integer;
begin
  insert into public.hari_bursa (
    tanggal, is_trading_day, keterangan, sumber, verified_at
  )
  values (
    v_today, false, 'Libur uji T54', 'uji', now()
  )
  on conflict (tanggal) do update
    set is_trading_day = false,
        keterangan = excluded.keterangan,
        sumber = excluded.sumber,
        verified_at = excluded.verified_at;

  v_rem := public.fn_cron_reminder();
  v_snap := public.fn_cron_snapshot();

  select count(*)::int into v_log_rem
  from public.sync_log
  where jenis = 'reminder'
    and status = 'sukses'
    and detail->>'dilewati' = 'true';

  select count(*)::int into v_log_snap
  from public.sync_log
  where jenis = 'snapshot_harian'
    and status = 'sukses'
    and detail->>'dilewati' = 'true';

  perform pg_temp.tc_report(
    'T54', 'Cron reminder/snapshot skip hari libur dan catat sync_log',
    coalesce((v_rem->>'ok')::boolean, false)
      and coalesce((v_rem->>'dilewati')::boolean, false)
      and (v_rem->>'diproses')::int = 0
      and (v_rem->>'gagal')::int = 0
      and coalesce((v_snap->>'ok')::boolean, false)
      and coalesce((v_snap->>'dilewati')::boolean, false)
      and (v_snap->>'diproses')::int = 0
      and (v_snap->>'gagal')::int = 0
      and v_log_rem >= 1
      and v_log_snap >= 1,
    format('rem=%s snap=%s log_rem=%s log_snap=%s',
      v_rem, v_snap, v_log_rem, v_log_snap)
  );
end;
$$;

-- ============================================================
-- T55 — Rekonsiliasi cron memproses semua profil + catat sync_log
-- ============================================================
do $$
declare
  v_hasil jsonb;
  v_detail jsonb;
begin
  v_hasil := public.fn_cron_rekonsiliasi();

  select sl.detail into v_detail
  from public.sync_log sl
  where sl.jenis = 'rekonsiliasi'
  order by sl.id desc
  limit 1;

  perform pg_temp.tc_report(
    'T55', 'Cron rekonsiliasi memproses 2 profil dan mencatat sync_log',
    coalesce((v_hasil->>'ok')::boolean, false)
      and (v_hasil->>'diproses')::int = 2
      and (v_hasil->>'gagal')::int = 0
      and (v_hasil->>'temuan_error')::int = 0
      and v_detail is not null
      and (v_detail->>'diproses')::int = 2,
    format('hasil=%s detail=%s', v_hasil, v_detail)
  );
end;
$$;

-- ============================================================
-- T56 — Retensi log 90 hari menghapus sync_log lama
-- ============================================================
do $$
declare
  v_hasil jsonb;
  v_lama integer;
  v_baru integer;
begin
  insert into public.sync_log (jenis, status, detail, created_at)
  values (
    'uji_retensi', 'sukses', '{"uji":"lama"}'::jsonb,
    now() - interval '100 days'
  );
  insert into public.sync_log (jenis, status, detail, created_at)
  values (
    'uji_retensi', 'sukses', '{"uji":"baru"}'::jsonb,
    now() - interval '10 days'
  );

  v_hasil := public.fn_cron_bersih_log();

  select count(*)::int into v_lama
  from public.sync_log
  where jenis = 'uji_retensi' and detail->>'uji' = 'lama';

  select count(*)::int into v_baru
  from public.sync_log
  where jenis = 'uji_retensi' and detail->>'uji' = 'baru';

  perform pg_temp.tc_report(
    'T56', 'Cron bersih log menghapus log >90 hari dan mempertahankan baru',
    coalesce((v_hasil->>'ok')::boolean, false)
      and coalesce((v_hasil->>'sync_log_dihapus')::int, 0) >= 1
      and v_lama = 0
      and v_baru = 1,
    format('hasil=%s lama=%s baru=%s', v_hasil, v_lama, v_baru)
  );
end;
$$;

-- ============================================================
-- T57 — Export backup service_role terisolasi per user & tolak null
-- ============================================================
do $$
declare
  v_a uuid := '00000000-0000-0000-0000-0000000000a1';
  v_exp jsonb;
  v_null jsonb;
  v_ok boolean;
  v_teks text;
  v_profil jsonb;
  v_sek jsonb;
begin
  execute 'set local role service_role';
  v_exp := public.fn_export_json_service(v_a);
  v_null := public.fn_export_json_service(null);
  execute 'reset role';

  v_profil := v_exp->'tables'->'profiles';
  v_sek := v_exp->'tables'->'sekuritas';
  v_teks := v_exp::text;

  v_ok :=
    v_exp->>'schema_version' = '3.3'
    and jsonb_array_length(v_profil) = 1
    and v_profil->0->>'user_id' = v_a::text
    and jsonb_array_length(v_sek) = 1
    and v_sek->0->>'user_id' = v_a::text
    and v_sek->0->>'nama' = 'Broker Ops A'
    and v_teks not like '%Broker Ops B%'
    and v_teks not like '%ops-a@test.local%'
    and (v_exp->'tables') ? 'saham'
    and (v_exp->'tables') ? 'harga_harian'
    and (v_exp->'tables') ? 'hari_bursa'
    and (v_exp->'tables') ? 'notifikasi'
    and (v_exp->'tables') ? 'log_perubahan'
    and v_null->>'ok' = 'false'
    and v_null->>'error_code' = 'FORBIDDEN';

  perform pg_temp.tc_report(
    'T57', 'Export service_role lengkap, terisolasi per user, tolak p_user null',
    v_ok,
    format('profil=%s sekuritas=%s null=%s', v_profil, v_sek, v_null)
  );
end;
$$;

-- ============================================================
-- T58 — Grant eksplisit service_role untuk akses tabel/sequence/view
-- (migration 019); anon tetap ditolak.
-- ============================================================
do $$
declare
  v_ok boolean;
begin
  v_ok :=
    has_schema_privilege('service_role', 'public', 'usage')
    and has_table_privilege('service_role', 'public.profiles', 'select')
    and has_table_privilege('service_role', 'public.sync_log', 'select')
    and has_table_privilege('service_role', 'public.sync_log', 'insert')
    and has_table_privilege('service_role', 'public.snapshot_portofolio', 'select')
    and has_table_privilege('service_role', 'public.v_cash_ledger', 'select')
    and has_sequence_privilege(
      'service_role', 'public.sync_log_id_seq', 'usage'
    )
    and has_function_privilege(
      'service_role', 'public.fn_export_json_service(uuid)', 'execute'
    )
    and not has_table_privilege('anon', 'public.profiles', 'select')
    and not has_table_privilege('anon', 'public.sync_log', 'select')
    and not has_table_privilege('authenticated', 'public.sync_log', 'select');

  perform pg_temp.tc_report(
    'T58',
    'Grant 019: service_role bisa baca/tulis tabel & sequence; anon/authenticated tetap ditolak',
    v_ok,
    format(
      'tabel=%s sync=%s view=%s seq=%s anon=%s',
      has_table_privilege('service_role', 'public.profiles', 'select'),
      has_table_privilege('service_role', 'public.sync_log', 'insert'),
      has_table_privilege('service_role', 'public.v_cash_ledger', 'select'),
      has_sequence_privilege('service_role', 'public.sync_log_id_seq', 'usage'),
      has_table_privilege('anon', 'public.profiles', 'select')
    )
  );
end;
$$;

select no, nama, ok, detail from test_hasil order by no;

rollback;
