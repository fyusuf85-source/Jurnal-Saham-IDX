-- ============================================================
-- 017_cron_jobs.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §9.3 Cron, §9.4 Reminder Cerdas, §12.4 Audit & Logging
--
-- Helper internal untuk pg_cron (tanpa auth.uid()):
-- - fn_cron_reminder()      : fn_reminder(user) semua profil + sync_log.
-- - fn_cron_snapshot()      : fn_snapshot_user(user, hari ini) semua profil.
-- - fn_cron_rekonsiliasi()  : rpc_rekonsiliasi per profil (claims lokal) + sync_log.
-- - fn_cron_bersih_log()    : hapus log_perubahan/sync_log > 90 hari.
--
-- Semua helper security definer, hanya owner/cron (bukan anon/authenticated).
-- Jadwal pg_cron memakai UTC (WIB = UTC+7):
-- - reminder  : */15 2-9 * * 1-5  (09:00–16:45 WIB, Senin–Jumat)
-- - snapshot  : 15 11 * * 1-5     (18:15 WIB, Senin–Jumat)
-- - rekonsiliasi: 0 19 * * *      (02:00 WIB)
-- - bersih log  : 0 20 * * *      (03:00 WIB)
--
-- Jika pg_cron belum diaktifkan di project (Dashboard → Database →
-- Extensions → pg_cron), blok penjadwalan di bawah dilewati dengan
-- NOTICE. Aktifkan pg_cron lalu jalankan ulang blok `do $cron$ ...`.
-- ============================================================

create or replace function public.fn_cron_reminder()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mulai timestamptz := clock_timestamp();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_user uuid;
  v_diproses integer := 0;
  v_gagal integer := 0;
  v_error jsonb := '[]'::jsonb;
  v_hasil jsonb;
  v_lewat boolean := false;
begin
  -- Skip hari libur / akhir pekan menurut kalender bursa.
  if extract(isodow from v_today) >= 6 or exists (
    select 1
    from public.hari_bursa hb
    where hb.tanggal = v_today
      and hb.is_trading_day = false
  ) then
    v_lewat := true;
  end if;

  if not v_lewat then
    for v_user in select p.user_id from public.profiles p loop
      v_diproses := v_diproses + 1;
      begin
        v_hasil := public.fn_reminder(v_user);
        if coalesce((v_hasil->>'ok')::boolean, false) is false then
          v_gagal := v_gagal + 1;
        end if;
      exception when others then
        v_gagal := v_gagal + 1;
        v_error := v_error || jsonb_build_array(
          jsonb_build_object('sqlstate', sqlstate)
        );
      end;
    end loop;
  end if;

  insert into public.sync_log (jenis, status, detail)
  values (
    'reminder',
    case
      when v_lewat then 'sukses'
      when v_gagal = 0 then 'sukses'
      when v_gagal = v_diproses then 'gagal'
      else 'sebagian'
    end,
    jsonb_build_object(
      'dilewati', v_lewat,
      'diproses', v_diproses,
      'gagal', v_gagal,
      'durasi_ms', round(extract(epoch from (clock_timestamp() - v_mulai)) * 1000)::int,
      'errors', v_error
    )
  );

  return jsonb_build_object(
    'ok', v_gagal = 0,
    'dilewati', v_lewat,
    'diproses', v_diproses,
    'gagal', v_gagal
  );
end;
$$;

create or replace function public.fn_cron_snapshot()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mulai timestamptz := clock_timestamp();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_user uuid;
  v_diproses integer := 0;
  v_gagal integer := 0;
  v_error jsonb := '[]'::jsonb;
  v_lewat boolean := false;
begin
  if extract(isodow from v_today) >= 6 or exists (
    select 1
    from public.hari_bursa hb
    where hb.tanggal = v_today
      and hb.is_trading_day = false
  ) then
    v_lewat := true;
  end if;

  if not v_lewat then
    for v_user in select p.user_id from public.profiles p loop
      v_diproses := v_diproses + 1;
      begin
        perform public.fn_snapshot_user(v_user, v_today);
      exception when others then
        v_gagal := v_gagal + 1;
        v_error := v_error || jsonb_build_array(
          jsonb_build_object('sqlstate', sqlstate)
        );
      end;
    end loop;
  end if;

  insert into public.sync_log (jenis, status, detail)
  values (
    'snapshot_harian',
    case
      when v_lewat then 'sukses'
      when v_gagal = 0 then 'sukses'
      when v_gagal = v_diproses then 'gagal'
      else 'sebagian'
    end,
    jsonb_build_object(
      'tanggal', v_today,
      'dilewati', v_lewat,
      'diproses', v_diproses,
      'gagal', v_gagal,
      'durasi_ms', round(extract(epoch from (clock_timestamp() - v_mulai)) * 1000)::int,
      'errors', v_error
    )
  );

  return jsonb_build_object(
    'ok', v_gagal = 0,
    'tanggal', v_today,
    'dilewati', v_lewat,
    'diproses', v_diproses,
    'gagal', v_gagal
  );
end;
$$;

create or replace function public.fn_cron_rekonsiliasi()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_mulai timestamptz := clock_timestamp();
  v_user uuid;
  v_hasil jsonb;
  v_diproses integer := 0;
  v_gagal integer := 0;
  v_temuan_error integer := 0;
  v_temuan_warning integer := 0;
  v_error jsonb := '[]'::jsonb;
begin
  for v_user in select p.user_id from public.profiles p loop
    v_diproses := v_diproses + 1;
    begin
      -- rpc_rekonsiliasi memakai auth.uid(); cron berjalan tanpa JWT,
      -- jadi set klaim lokal untuk user yang sedang diperiksa.
      perform set_config('request.jwt.claim.sub', v_user::text, true);
      perform set_config(
        'request.jwt.claims',
        jsonb_build_object(
          'sub', v_user::text,
          'role', 'authenticated'
        )::text,
        true
      );
      v_hasil := public.rpc_rekonsiliasi();

      if coalesce((v_hasil->>'ok')::boolean, false) is false then
        v_gagal := v_gagal + 1;
      else
        v_temuan_error := v_temuan_error
          + coalesce((v_hasil->>'jumlah_error')::integer, 0);
        v_temuan_warning := v_temuan_warning
          + coalesce((v_hasil->>'jumlah_warning')::integer, 0);
      end if;
    exception when others then
      v_gagal := v_gagal + 1;
      v_error := v_error || jsonb_build_array(
        jsonb_build_object('sqlstate', sqlstate)
      );
    end;
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);

  insert into public.sync_log (jenis, status, detail)
  values (
    'rekonsiliasi',
    case
      when v_gagal > 0 and v_gagal = v_diproses then 'gagal'
      when v_gagal > 0 or v_temuan_error > 0 then 'sebagian'
      else 'sukses'
    end,
    jsonb_build_object(
      'diproses', v_diproses,
      'gagal', v_gagal,
      'temuan_error', v_temuan_error,
      'temuan_warning', v_temuan_warning,
      'durasi_ms', round(extract(epoch from (clock_timestamp() - v_mulai)) * 1000)::int,
      'errors', v_error
    )
  );

  return jsonb_build_object(
    'ok', v_gagal = 0 and v_temuan_error = 0,
    'diproses', v_diproses,
    'gagal', v_gagal,
    'temuan_error', v_temuan_error,
    'temuan_warning', v_temuan_warning
  );
end;
$$;

create or replace function public.fn_cron_bersih_log()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_batas timestamptz := now() - interval '90 days';
  v_log integer := 0;
  v_sync integer := 0;
begin
  delete from public.log_perubahan lp
  where lp.created_at < v_batas;
  get diagnostics v_log = row_count;

  delete from public.sync_log sl
  where sl.created_at < v_batas;
  get diagnostics v_sync = row_count;

  insert into public.sync_log (jenis, status, detail)
  values (
    'bersih_log',
    'sukses',
    jsonb_build_object(
      'batas_hari', 90,
      'log_perubahan_dihapus', v_log,
      'sync_log_dihapus', v_sync
    )
  );

  return jsonb_build_object(
    'ok', true,
    'log_perubahan_dihapus', v_log,
    'sync_log_dihapus', v_sync
  );
end;
$$;

revoke all on function public.fn_cron_reminder() from public, anon, authenticated;
revoke all on function public.fn_cron_snapshot() from public, anon, authenticated;
revoke all on function public.fn_cron_rekonsiliasi() from public, anon, authenticated;
revoke all on function public.fn_cron_bersih_log() from public, anon, authenticated;

grant execute on function public.fn_cron_reminder() to service_role;
grant execute on function public.fn_cron_snapshot() to service_role;
grant execute on function public.fn_cron_rekonsiliasi() to service_role;
grant execute on function public.fn_cron_bersih_log() to service_role;

-- ============================================================
-- Jadwal pg_cron (idempoten berdasarkan jobname).
-- ============================================================
do $cron$
begin
  if exists (
    select 1 from pg_available_extensions where name = 'pg_cron'
  ) then
    begin
      execute 'create extension if not exists pg_cron';
      execute $j$select cron.schedule(
        'jurnal-saham-reminder-15m',
        '*/15 2-9 * * 1-5',
        'select public.fn_cron_reminder()'
      )$j$;
      execute $j$select cron.schedule(
        'jurnal-saham-snapshot-harian',
        '15 11 * * 1-5',
        'select public.fn_cron_snapshot()'
      )$j$;
      execute $j$select cron.schedule(
        'jurnal-saham-rekonsiliasi-harian',
        '0 19 * * *',
        'select public.fn_cron_rekonsiliasi()'
      )$j$;
      execute $j$select cron.schedule(
        'jurnal-saham-bersih-log',
        '0 20 * * *',
        'select public.fn_cron_bersih_log()'
      )$j$;
    exception when others then
      raise notice 'pg_cron belum aktif; jadwal dilewati: %', sqlerrm;
    end;
  else
    raise notice 'pg_cron tidak tersedia; jadwal dilewati. Aktifkan pg_cron lalu jalankan ulang blok jadwal di 017_cron_jobs.sql.';
  end if;
end;
$cron$;
