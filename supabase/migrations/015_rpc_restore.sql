-- ============================================================
-- 015_rpc_restore.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §8.6, §18.11
--
-- Restore backup JSON yang dihasilkan rpc_export_json ke project
-- kosong. Hanya dapat dieksekusi service_role (bukan browser).
--
-- Prinsip:
-- - ID, seq, created_at dipertahankan (OVERRIDING SYSTEM VALUE).
-- - Semua user_id lama diremap ke p_user.
-- - Tabel turunan (posisi, alokasi, snapshot) tidak diimpor;
--   dibangun ulang lewat replay dan batch snapshot.
-- - Trigger replay, audit, dan penanda snapshot dilewati selama
--   restore dengan set_config('app.restore', 'on', true).
-- - Semua perubahan berada dalam satu transaksi; error = rollback.
-- ============================================================

-- ---------- Audit trigger menghormati mode restore ----------
create or replace function public.fn_log_perubahan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_record uuid;
  v_lama jsonb;
  v_baru jsonb;
begin
  if coalesce(current_setting('app.restore', true), '') = 'on' then
    return null;
  end if;

  if tg_op = 'DELETE' then
    v_user := old.user_id;
    v_record := old.id;
    v_lama := to_jsonb(old);
    v_baru := null;
  elsif tg_op = 'UPDATE' then
    v_user := new.user_id;
    v_record := new.id;
    v_lama := to_jsonb(old);
    v_baru := to_jsonb(new);
  else
    v_user := new.user_id;
    v_record := new.id;
    v_lama := null;
    v_baru := to_jsonb(new);
  end if;

  insert into public.log_perubahan
    (user_id, tabel, record_id, aksi, data_lama, data_baru)
  values
    (v_user, tg_table_name, v_record, lower(tg_op), v_lama, v_baru);

  return null;
end;
$$;

-- ============================================================
-- fn_restore_json
-- ============================================================

create or replace function public.fn_restore_json(
  p_data jsonb,
  p_user uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tables jsonb;
  v_key text;
  v_tbl text;
  v_rows jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_restore_sebelum text;
  v_dari date;
  v_n integer;
  v_required text[] := array[
    'profiles', 'saham', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'arus_dana', 'dividen', 'aksi_korporasi',
    'aksi_korporasi_kompensasi', 'transfer_saham', 'watchlist',
    'harga_manual', 'harga_harian', 'benchmark_ihsg', 'hari_bursa'
  ];
  v_all text[] := array[
    'profiles', 'saham', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'arus_dana', 'dividen', 'aksi_korporasi',
    'aksi_korporasi_kompensasi', 'transfer_saham', 'watchlist',
    'harga_manual', 'harga_harian', 'benchmark_ihsg', 'hari_bursa',
    'notifikasi', 'reminder_dismissed', 'log_perubahan', 'sync_log'
  ];
  -- Urutan insert mengikuti FK (Spec §18.11.1).
  v_user_tables text[] := array[
    'sekuritas', 'import_batches', 'rencana_trading', 'transaksi',
    'arus_dana', 'dividen', 'aksi_korporasi', 'aksi_korporasi_kompensasi',
    'transfer_saham', 'watchlist', 'harga_manual', 'notifikasi',
    'reminder_dismissed', 'log_perubahan'
  ];
begin
  if p_user is null then
    raise exception 'VALIDATION_ERROR: user tujuan wajib diisi.'
      using errcode = '22023';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'VALIDATION_ERROR: user tujuan tidak ditemukan di auth.users.'
      using errcode = '22023';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'VALIDATION_ERROR: file backup tidak berupa objek JSON.'
      using errcode = '22023';
  end if;

  if coalesce(p_data->>'schema_version', '') <> '3.3' then
    raise exception 'VALIDATION_ERROR: schema_version backup harus 3.3.'
      using errcode = '22023';
  end if;

  v_tables := p_data->'tables';
  if v_tables is null or jsonb_typeof(v_tables) <> 'object' then
    raise exception 'VALIDATION_ERROR: bagian tables pada backup tidak ditemukan.'
      using errcode = '22023';
  end if;

  foreach v_key in array v_all loop
    if v_tables ? v_key and jsonb_typeof(v_tables->v_key) <> 'array' then
      raise exception 'VALIDATION_ERROR: tabel % pada backup harus berupa array.', v_key
        using errcode = '22023';
    end if;
  end loop;

  foreach v_key in array v_required loop
    if not (v_tables ? v_key) then
      raise exception 'VALIDATION_ERROR: tabel wajib % tidak ada pada backup.', v_key
        using errcode = '22023';
    end if;
  end loop;

  -- Restore hanya ke akun kosong (profil dari trigger auth diperbolehkan).
  if exists (select 1 from public.sekuritas where user_id = p_user)
     or exists (select 1 from public.import_batches where user_id = p_user)
     or exists (select 1 from public.rencana_trading where user_id = p_user)
     or exists (select 1 from public.transaksi where user_id = p_user)
     or exists (select 1 from public.arus_dana where user_id = p_user)
     or exists (select 1 from public.dividen where user_id = p_user)
     or exists (select 1 from public.aksi_korporasi where user_id = p_user)
     or exists (select 1 from public.aksi_korporasi_kompensasi where user_id = p_user)
     or exists (select 1 from public.transfer_saham where user_id = p_user)
     or exists (select 1 from public.watchlist where user_id = p_user)
     or exists (select 1 from public.harga_manual where user_id = p_user)
     or exists (select 1 from public.notifikasi where user_id = p_user)
     or exists (select 1 from public.reminder_dismissed where user_id = p_user)
     or exists (select 1 from public.posisi_lots where user_id = p_user)
     or exists (select 1 from public.posisi_saham where user_id = p_user)
     or exists (select 1 from public.snapshot_portofolio where user_id = p_user)
     or exists (select 1 from public.log_perubahan where user_id = p_user)
  then
    raise exception 'CONFLICT: user tujuan sudah memiliki data; restore hanya untuk project kosong.'
      using errcode = '23505';
  end if;

  v_restore_sebelum := coalesce(current_setting('app.restore', true), '');
  perform set_config('app.restore', 'on', true);

  -- ---------- Master saham (upsert; seed 010 mungkin sudah mengisi sebagian) ----------
  if jsonb_array_length(v_tables->'saham') > 0 then
    insert into public.saham (kode, nama, sektor, papan, is_active, updated_at)
    select x.kode, x.nama, x.sektor, x.papan,
           coalesce(x.is_active, true), coalesce(x.updated_at, now())
    from jsonb_populate_recordset(null::public.saham, v_tables->'saham') x
    on conflict (kode) do update
      set nama = excluded.nama,
          sektor = excluded.sektor,
          papan = excluded.papan,
          is_active = excluded.is_active,
          updated_at = excluded.updated_at;
  end if;

  -- ---------- Profil: remap user_id, pertahankan isi backup ----------
  insert into public.profiles (
    user_id, nama, fee_default_beli, fee_default_jual,
    modal_disetor_cache, snapshot_usang_sejak, timezone, locale,
    created_at, updated_at
  )
  select
    p_user,
    x.nama,
    coalesce(x.fee_default_beli, 0.0015),
    coalesce(x.fee_default_jual, 0.0025),
    coalesce(x.modal_disetor_cache, 0),
    x.snapshot_usang_sejak,
    coalesce(x.timezone, 'Asia/Jakarta'),
    coalesce(x.locale, 'id-ID'),
    coalesce(x.created_at, now()),
    coalesce(x.updated_at, now())
  from jsonb_populate_recordset(null::public.profiles, v_tables->'profiles') x
  limit 1
  on conflict (user_id) do update
    set nama = excluded.nama,
        fee_default_beli = excluded.fee_default_beli,
        fee_default_jual = excluded.fee_default_jual,
        modal_disetor_cache = excluded.modal_disetor_cache,
        snapshot_usang_sejak = excluded.snapshot_usang_sejak,
        timezone = excluded.timezone,
        locale = excluded.locale,
        created_at = excluded.created_at,
        updated_at = excluded.updated_at;

  -- ---------- Tabel milik user (event/sumber) ----------
  foreach v_tbl in array v_user_tables loop
    v_rows := coalesce(v_tables->v_tbl, '[]'::jsonb);
    if jsonb_array_length(v_rows) > 0 then
      execute format(
        'insert into public.%1$I overriding system value '
        'select (jsonb_populate_record(null::public.%1$I, '
        '  jsonb_set(e, ''{user_id}'', to_jsonb($1)))).* '
        'from jsonb_array_elements($2) e',
        v_tbl
      ) using p_user, v_rows;
    end if;
  end loop;

  -- ---------- Tabel shared/master (upsert) ----------
  if jsonb_array_length(v_tables->'harga_harian') > 0 then
    insert into public.harga_harian (
      kode_saham, tanggal, open_price, high_price, low_price,
      close_price, volume, sumber, updated_at
    )
    select x.kode_saham, x.tanggal, x.open_price, x.high_price, x.low_price,
           x.close_price, x.volume, coalesce(x.sumber, 'eod'),
           coalesce(x.updated_at, now())
    from jsonb_populate_recordset(null::public.harga_harian, v_tables->'harga_harian') x
    on conflict (kode_saham, tanggal) do update
      set open_price = excluded.open_price,
          high_price = excluded.high_price,
          low_price = excluded.low_price,
          close_price = excluded.close_price,
          volume = excluded.volume,
          sumber = excluded.sumber,
          updated_at = excluded.updated_at;
  end if;

  if jsonb_array_length(v_tables->'benchmark_ihsg') > 0 then
    insert into public.benchmark_ihsg (tanggal, close)
    select x.tanggal, x.close
    from jsonb_populate_recordset(null::public.benchmark_ihsg, v_tables->'benchmark_ihsg') x
    on conflict (tanggal) do update
      set close = excluded.close;
  end if;

  if jsonb_array_length(v_tables->'hari_bursa') > 0 then
    insert into public.hari_bursa (
      tanggal, is_trading_day, keterangan, sumber, verified_at, updated_at
    )
    select x.tanggal, coalesce(x.is_trading_day, true), x.keterangan,
           x.sumber, x.verified_at, coalesce(x.updated_at, now())
    from jsonb_populate_recordset(null::public.hari_bursa, v_tables->'hari_bursa') x
    on conflict (tanggal) do update
      set is_trading_day = excluded.is_trading_day,
          keterangan = excluded.keterangan,
          sumber = excluded.sumber,
          verified_at = excluded.verified_at,
          updated_at = excluded.updated_at;
  end if;

  -- ---------- sync_log opsional (diagnostik, tanpa user_id) ----------
  if v_tables ? 'sync_log' and jsonb_array_length(v_tables->'sync_log') > 0 then
    insert into public.sync_log overriding system value
    select (jsonb_populate_record(null::public.sync_log, e)).*
    from jsonb_array_elements(v_tables->'sync_log') e
    on conflict (id) do nothing;
  end if;

  -- ---------- Sequence ke nilai maksimum ----------
  perform setval(
    'public.aksi_korporasi_seq_seq'::regclass,
    coalesce((select max(seq) from public.aksi_korporasi), 0) + 1,
    false
  );
  perform setval(
    'public.dividen_seq_seq'::regclass,
    coalesce((select max(seq) from public.dividen), 0) + 1,
    false
  );
  perform setval(
    'public.transaksi_seq_seq'::regclass,
    coalesce((select max(seq) from public.transaksi), 0) + 1,
    false
  );
  perform setval(
    'public.transfer_saham_seq_seq'::regclass,
    coalesce((select max(seq) from public.transfer_saham), 0) + 1,
    false
  );
  perform setval(
    'public.log_perubahan_id_seq'::regclass,
    coalesce((select max(id) from public.log_perubahan), 0) + 1,
    false
  );
  perform setval(
    'public.sync_log_id_seq'::regclass,
    coalesce((select max(id) from public.sync_log), 0) + 1,
    false
  );

  -- ---------- Rebuild derived ----------
  perform public.fn_recompute_user(p_user);

  delete from public.snapshot_portofolio where user_id = p_user;

  select min(d) into v_dari
  from (
    select min(tanggal) as d from public.transaksi where user_id = p_user
    union all
    select min(tanggal) from public.arus_dana where user_id = p_user
    union all
    select min(tanggal) from public.transfer_saham where user_id = p_user
    union all
    select min(tanggal_bayar) from public.dividen where user_id = p_user
    union all
    select min(tanggal_efektif) from public.aksi_korporasi where user_id = p_user
    union all
    select min(tanggal) from public.harga_manual where user_id = p_user
  ) x;

  update public.profiles p
  set snapshot_usang_sejak = v_dari
  where p.user_id = p_user;

  -- ---------- Ringkasan jumlah baris yang dipulihkan ----------
  foreach v_key in array v_all loop
    if v_tables ? v_key then
      v_counts := v_counts || jsonb_build_object(
        v_key, jsonb_array_length(v_tables->v_key)
      );
    end if;
  end loop;

  -- Pastikan mode restore tidak bocor ke call berikutnya dalam transaksi sama.
  perform set_config('app.restore', v_restore_sebelum, true);

  insert into public.sync_log (jenis, status, detail)
  values (
    'restore',
    'sukses',
    jsonb_build_object(
      'user_id', p_user,
      'dipulihkan_pada', to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"'),
      'jumlah', v_counts,
      'snapshot_usang_sejak', v_dari
    )
  );

  return jsonb_build_object(
    'ok', true,
    'user_id', p_user,
    'restored', v_counts,
    'recomputed', true,
    'snapshot_usang_sejak', v_dari,
    'perlu_snapshot', v_dari is not null,
    'warnings', '[]'::jsonb
  );
exception
  when others then
    perform set_config('app.restore', v_restore_sebelum, true);
    raise;
end;
$$;

-- ============================================================
-- fn_restore_snapshot_batch
-- Internal service-role: bangun snapshot historis per batch
-- maksimum 365 hari agar restore tidak melewati batas statement.
-- ============================================================

create or replace function public.fn_restore_snapshot_batch(
  p_user uuid,
  p_maks_hari integer default 365
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dari date;
  v_sampai date := (now() at time zone 'Asia/Jakarta')::date;
  v_hari integer := least(greatest(coalesce(p_maks_hari, 365), 1), 365);
  v_akhir date;
  v_tgl date;
  v_rebuilt integer := 0;
  v_lanjut boolean := false;
begin
  if p_user is null then
    raise exception 'VALIDATION_ERROR: user wajib diisi.'
      using errcode = '22023';
  end if;

  select p.snapshot_usang_sejak into v_dari
  from public.profiles p
  where p.user_id = p_user;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'NOT_FOUND',
      'message', 'Profil user tujuan tidak ditemukan.',
      'rebuilt', 0,
      'dari', null,
      'sampai', null,
      'lanjut', false
    );
  end if;

  if v_dari is null then
    return jsonb_build_object(
      'ok', true, 'rebuilt', 0, 'dari', null, 'sampai', null, 'lanjut', false
    );
  end if;

  if v_dari > v_sampai then
    update public.profiles p
    set snapshot_usang_sejak = null
    where p.user_id = p_user;

    return jsonb_build_object(
      'ok', true, 'rebuilt', 0, 'dari', v_dari, 'sampai', v_sampai, 'lanjut', false
    );
  end if;

  v_akhir := least(v_sampai, v_dari + v_hari - 1);
  v_tgl := v_dari;
  while v_tgl <= v_akhir loop
    perform public.fn_snapshot_user(p_user, v_tgl);
    v_rebuilt := v_rebuilt + 1;
    v_tgl := v_tgl + 1;
  end loop;

  v_lanjut := v_akhir < v_sampai;

  update public.profiles p
  set snapshot_usang_sejak = case when v_lanjut then v_akhir + 1 else null end
  where p.user_id = p_user;

  return jsonb_build_object(
    'ok', true,
    'rebuilt', v_rebuilt,
    'dari', v_dari,
    'sampai', v_akhir,
    'lanjut', v_lanjut
  );
end;
$$;

-- ============================================================
-- Grant/revoke: hanya service_role yang boleh restore.
-- ============================================================

revoke all on function public.fn_restore_json(jsonb, uuid)
  from public, anon, authenticated;
revoke all on function public.fn_restore_snapshot_batch(uuid, integer)
  from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.fn_restore_json(jsonb, uuid) to service_role';
    execute 'grant execute on function public.fn_restore_snapshot_batch(uuid, integer) to service_role';
  end if;
end
$do$;
