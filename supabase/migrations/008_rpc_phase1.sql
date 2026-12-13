-- ============================================================
-- 008_rpc_phase1.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §18.8, §18.9, §9.2, §17.8
--
-- RPC Phase 1:
-- - transaksi/transfer simpan & hapus (definer, replay)
-- - input harga manual (invoker, direct-write)
-- - bangun ulang snapshot (definer)
-- - RPC baca dashboard/portofolio/grafik/perbandingan/realized
-- - validasi transaksi/transfer
-- - rekonsiliasi dan export JSON
-- ============================================================

-- ============================================================
-- Penanda snapshot usang (§9.2)
-- ============================================================

create or replace function public.fn_tandai_snapshot_usang()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kolom text;
  v_user uuid;
  v_tanggal date;
  v_user_lama uuid;
  v_tanggal_lama date;
begin
  if coalesce(current_setting('app.restore', true), '') = 'on' then
    return null;
  end if;

  v_kolom := tg_argv[0];

  if tg_op = 'DELETE' then
    v_user := old.user_id;
    v_tanggal := (to_jsonb(old) ->> v_kolom)::date;
  else
    v_user := new.user_id;
    v_tanggal := (to_jsonb(new) ->> v_kolom)::date;

    if tg_op = 'UPDATE' then
      v_user_lama := old.user_id;
      v_tanggal_lama := (to_jsonb(old) ->> v_kolom)::date;
    end if;
  end if;

  if v_user is not null and v_tanggal is not null then
    update public.profiles p
    set snapshot_usang_sejak = case
      when p.snapshot_usang_sejak is null then v_tanggal
      else least(p.snapshot_usang_sejak, v_tanggal)
    end
    where p.user_id = v_user;
  end if;

  if v_user_lama is not null and v_tanggal_lama is not null
     and v_user_lama is distinct from v_user then
    update public.profiles p
    set snapshot_usang_sejak = case
      when p.snapshot_usang_sejak is null then v_tanggal_lama
      else least(p.snapshot_usang_sejak, v_tanggal_lama)
    end
    where p.user_id = v_user_lama;
  end if;

  return null;
end;
$$;

create trigger trg_usang_transaksi
after insert or update or delete on public.transaksi
for each row execute function public.fn_tandai_snapshot_usang('tanggal');

create trigger trg_usang_transfer
after insert or update or delete on public.transfer_saham
for each row execute function public.fn_tandai_snapshot_usang('tanggal');

create trigger trg_usang_dividen
after insert or update or delete on public.dividen
for each row execute function public.fn_tandai_snapshot_usang('tanggal_bayar');

create trigger trg_usang_aksi
after insert or update or delete on public.aksi_korporasi
for each row execute function public.fn_tandai_snapshot_usang('tanggal_efektif');

create trigger trg_usang_arus
after insert or update or delete on public.arus_dana
for each row execute function public.fn_tandai_snapshot_usang('tanggal');

create trigger trg_usang_harga_manual
after insert or update or delete on public.harga_manual
for each row execute function public.fn_tandai_snapshot_usang('tanggal');

-- ============================================================
-- rpc_transaksi_simpan
-- ============================================================

create or replace function public.rpc_transaksi_simpan(
  p_id uuid default null,
  p_tanggal date default null,
  p_kode text default null,
  p_tipe text default null,
  p_sekuritas_id uuid default null,
  p_lembar integer default null,
  p_harga numeric default null,
  p_fee_pct numeric default null,
  p_sumber_beli text default 'pasar',
  p_alasan_kategori text default null,
  p_alasan_detail text default null,
  p_catatan text default null,
  p_rencana_id uuid default null,
  p_client_request_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_kode text;
  v_tipe text;
  v_sumber text;
  v_fee numeric(6,4);
  v_fee_beli numeric(6,4);
  v_fee_jual numeric(6,4);
  v_def_beli numeric(6,4);
  v_def_jual numeric(6,4);
  v_msg text;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  v_kode := upper(btrim(coalesce(p_kode, '')));
  v_tipe := lower(btrim(coalesce(p_tipe, '')));

  if p_tanggal is null or p_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal transaksi wajib diisi dan tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_tipe not in ('beli', 'jual') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tipe transaksi harus beli atau jual.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_lembar is null or p_lembar <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Lembar harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_harga is null or p_harga <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Harga harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Kode saham tidak dikenal: ' || v_kode, 'warnings', '[]'::jsonb
    );
  end if;

  select s.fee_beli, s.fee_jual, p.fee_default_beli, p.fee_default_jual
    into v_fee_beli, v_fee_jual, v_def_beli, v_def_jual
  from public.sekuritas s
  join public.profiles p on p.user_id = s.user_id
  where s.id = p_sekuritas_id and s.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  v_sumber := case
    when v_tipe = 'beli' then coalesce(p_sumber_beli, 'pasar')
    else 'pasar'
  end;

  if v_sumber not in ('pasar', 'ipo', 'hmetd') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Sumber beli tidak dikenal.', 'warnings', '[]'::jsonb
    );
  end if;

  v_fee := coalesce(
    p_fee_pct,
    case
      when v_tipe = 'beli' and v_sumber = 'hmetd' then 0
      when v_tipe = 'beli' then coalesce(v_fee_beli, v_def_beli)
      else coalesce(v_fee_jual, v_def_jual)
    end
  );

  if v_fee < 0 or v_fee > 0.05 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'fee_pct harus 0 sampai 0,05.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_rencana_id is not null and not exists (
    select 1 from public.rencana_trading r
    where r.id = p_rencana_id and r.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Rencana trading tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_id is null and p_client_request_id is not null then
    select t.id into v_id
    from public.transaksi t
    where t.user_id = v_user
      and t.client_request_id = p_client_request_id;

    if found then
      return jsonb_build_object(
        'ok', true, 'id', v_id, 'error_code', null, 'message', null,
        'warnings', jsonb_build_array('DUPLICATE_REQUEST')
      );
    end if;
  end if;

  if p_id is not null and not exists (
    select 1 from public.transaksi t
    where t.id = p_id and t.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Transaksi tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    if p_id is null then
      insert into public.transaksi (
        user_id, sekuritas_id, rencana_id, tanggal, kode_saham, tipe,
        sumber_beli, lembar, harga, fee_pct, alasan_kategori,
        alasan_detail, catatan, client_request_id
      ) values (
        v_user, p_sekuritas_id, p_rencana_id, p_tanggal, v_kode, v_tipe,
        v_sumber, p_lembar, p_harga, v_fee, p_alasan_kategori,
        p_alasan_detail, p_catatan, p_client_request_id
      )
      returning id into v_id;
    else
      update public.transaksi t
      set sekuritas_id = p_sekuritas_id,
          rencana_id = p_rencana_id,
          tanggal = p_tanggal,
          kode_saham = v_kode,
          tipe = v_tipe,
          sumber_beli = v_sumber,
          lembar = p_lembar,
          harga = p_harga,
          fee_pct = v_fee,
          alasan_kategori = p_alasan_kategori,
          alasan_detail = p_alasan_detail,
          catatan = p_catatan,
          client_request_id = coalesce(p_client_request_id, t.client_request_id)
      where t.id = p_id and t.user_id = v_user;

      if not found then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
          'message', 'Transaksi tidak ditemukan.', 'warnings', '[]'::jsonb
        );
      end if;

      v_id := p_id;
    end if;
  exception
    when unique_violation then
      if p_client_request_id is not null then
        select t.id into v_id
        from public.transaksi t
        where t.user_id = v_user
          and t.client_request_id = p_client_request_id;

        if found then
          return jsonb_build_object(
            'ok', true, 'id', v_id, 'error_code', null, 'message', null,
            'warnings', jsonb_build_array('DUPLICATE_REQUEST')
          );
        end if;
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message', 'Transaksi bentrok dengan data yang sudah ada.',
        'warnings', '[]'::jsonb
      );
    when others then
      v_msg := sqlerrm;

      if v_msg like 'OVERSELL:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'OVERSELL',
          'message', replace(v_msg, 'OVERSELL: ', ''), 'warnings', '[]'::jsonb
        );
      end if;

      if v_msg like 'TRANSFER_INSUFFICIENT:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'TRANSFER_INSUFFICIENT',
          'message', replace(v_msg, 'TRANSFER_INSUFFICIENT: ', ''),
          'warnings', '[]'::jsonb
        );
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Transaksi ditolak. Periksa kembali data.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_transaksi_hapus
-- ============================================================

create or replace function public.rpc_transaksi_hapus(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_batch uuid;
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  select t.import_batch_id into v_batch
  from public.transaksi t
  where t.id = p_id and t.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Transaksi tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_batch is not null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'CONFLICT',
      'message', 'Transaksi berasal dari impor. Batalkan batch terlebih dahulu.',
      'warnings', '[]'::jsonb
    );
  end if;

  begin
    delete from public.transaksi t
    where t.id = p_id and t.user_id = v_user;
  exception
    when others then
      v_msg := sqlerrm;

      if v_msg like 'OVERSELL:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'OVERSELL',
          'message', replace(v_msg, 'OVERSELL: ', ''), 'warnings', '[]'::jsonb
        );
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Transaksi tidak dapat dihapus. Periksa transaksi sesudahnya.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', p_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_transfer_simpan
-- ============================================================

create or replace function public.rpc_transfer_simpan(
  p_id uuid default null,
  p_tanggal date default null,
  p_kode text default null,
  p_sekuritas_asal uuid default null,
  p_sekuritas_tujuan uuid default null,
  p_lembar integer default null,
  p_biaya numeric default 0,
  p_catatan text default null,
  p_client_request_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_kode text;
  v_biaya numeric(20,2) := coalesce(p_biaya, 0);
  v_msg text;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  v_kode := upper(btrim(coalesce(p_kode, '')));

  if p_tanggal is null or p_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal transfer wajib diisi dan tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_lembar is null or p_lembar <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Lembar transfer harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_biaya < 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Biaya transfer tidak boleh negatif.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_sekuritas_asal is null or p_sekuritas_tujuan is null
     or p_sekuritas_asal = p_sekuritas_tujuan then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Broker asal dan tujuan harus berbeda.', 'warnings', '[]'::jsonb
    );
  end if;

  if (select count(*) from public.sekuritas s
      where s.user_id = v_user
        and s.id in (p_sekuritas_asal, p_sekuritas_tujuan)) <> 2 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Broker asal atau tujuan tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Kode saham tidak dikenal: ' || v_kode, 'warnings', '[]'::jsonb
    );
  end if;

  if p_id is null and p_client_request_id is not null then
    select tr.id into v_id
    from public.transfer_saham tr
    where tr.user_id = v_user
      and tr.client_request_id = p_client_request_id;

    if found then
      return jsonb_build_object(
        'ok', true, 'id', v_id, 'error_code', null, 'message', null,
        'warnings', jsonb_build_array('DUPLICATE_REQUEST')
      );
    end if;
  end if;

  if p_id is not null and not exists (
    select 1 from public.transfer_saham tr
    where tr.id = p_id and tr.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Transfer tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    if p_id is null then
      insert into public.transfer_saham (
        user_id, kode_saham, tanggal, sekuritas_asal, sekuritas_tujuan,
        lembar, biaya, catatan, client_request_id
      ) values (
        v_user, v_kode, p_tanggal, p_sekuritas_asal, p_sekuritas_tujuan,
        p_lembar, v_biaya, p_catatan, p_client_request_id
      )
      returning id into v_id;
    else
      update public.transfer_saham tr
      set kode_saham = v_kode,
          tanggal = p_tanggal,
          sekuritas_asal = p_sekuritas_asal,
          sekuritas_tujuan = p_sekuritas_tujuan,
          lembar = p_lembar,
          biaya = v_biaya,
          catatan = p_catatan,
          client_request_id = coalesce(p_client_request_id, tr.client_request_id)
      where tr.id = p_id and tr.user_id = v_user;

      if not found then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
          'message', 'Transfer tidak ditemukan.', 'warnings', '[]'::jsonb
        );
      end if;

      v_id := p_id;
    end if;
  exception
    when unique_violation then
      if p_client_request_id is not null then
        select tr.id into v_id
        from public.transfer_saham tr
        where tr.user_id = v_user
          and tr.client_request_id = p_client_request_id;

        if found then
          return jsonb_build_object(
            'ok', true, 'id', v_id, 'error_code', null, 'message', null,
            'warnings', jsonb_build_array('DUPLICATE_REQUEST')
          );
        end if;
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message', 'Transfer bentrok dengan data yang sudah ada.',
        'warnings', '[]'::jsonb
      );
    when others then
      v_msg := sqlerrm;

      if v_msg like 'TRANSFER_INSUFFICIENT:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'TRANSFER_INSUFFICIENT',
          'message', replace(v_msg, 'TRANSFER_INSUFFICIENT: ', ''),
          'warnings', '[]'::jsonb
        );
      end if;

      if v_msg like 'OVERSELL:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'OVERSELL',
          'message', replace(v_msg, 'OVERSELL: ', ''), 'warnings', '[]'::jsonb
        );
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Transfer ditolak. Periksa kembali data.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_transfer_hapus
-- ============================================================

create or replace function public.rpc_transfer_hapus(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (
    select 1 from public.transfer_saham tr
    where tr.id = p_id and tr.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Transfer tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    delete from public.transfer_saham tr
    where tr.id = p_id and tr.user_id = v_user;
  exception
    when others then
      v_msg := sqlerrm;

      if v_msg like 'OVERSELL:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'OVERSELL',
          'message', replace(v_msg, 'OVERSELL: ', ''), 'warnings', '[]'::jsonb
        );
      end if;

      if v_msg like 'TRANSFER_INSUFFICIENT:%' then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'TRANSFER_INSUFFICIENT',
          'message', replace(v_msg, 'TRANSFER_INSUFFICIENT: ', ''),
          'warnings', '[]'::jsonb
        );
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Transfer tidak dapat dihapus. Periksa transaksi sesudahnya.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', p_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_input_harga_manual (invoker, hanya harga_manual)
-- ============================================================

create or replace function public.rpc_input_harga_manual(
  p_kode text,
  p_tanggal date,
  p_close numeric
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_id uuid;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal harga wajib diisi dan tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_close is null or p_close <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Harga close harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Kode saham tidak dikenal: ' || v_kode, 'warnings', '[]'::jsonb
    );
  end if;

  insert into public.harga_manual (user_id, kode_saham, tanggal, close_price)
  values (v_user, v_kode, p_tanggal, p_close)
  on conflict (user_id, kode_saham, tanggal)
  do update set close_price = excluded.close_price
  returning id into v_id;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_bangun_ulang_snapshot
-- ============================================================

create or replace function public.rpc_bangun_ulang_snapshot()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_dari date;
  v_sampai date := (now() at time zone 'Asia/Jakarta')::date;
  v_akhir date;
  v_tanggal date;
  v_rebuilt integer := 0;
  v_lanjut boolean := false;
  v_warnings jsonb := '[]'::jsonb;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  select p.snapshot_usang_sejak into v_dari
  from public.profiles p
  where p.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'error_code', 'NOT_FOUND',
      'message', 'Profil tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_dari is null then
    return jsonb_build_object(
      'ok', true, 'rebuilt', 0, 'dari', null, 'sampai', null,
      'warnings', '[]'::jsonb
    );
  end if;

  if v_dari > v_sampai then
    update public.profiles p
    set snapshot_usang_sejak = null
    where p.user_id = v_user;

    return jsonb_build_object(
      'ok', true, 'rebuilt', 0, 'dari', v_dari, 'sampai', v_sampai,
      'warnings', '[]'::jsonb
    );
  end if;

  if v_sampai - v_dari > 364 then
    v_akhir := v_dari + 364;
    v_lanjut := true;
    v_warnings := jsonb_build_array('BATAS_365_HARI');
  else
    v_akhir := v_sampai;
  end if;

  v_tanggal := v_dari;
  while v_tanggal <= v_akhir loop
    perform public.fn_snapshot_user(v_user, v_tanggal);
    v_rebuilt := v_rebuilt + 1;
    v_tanggal := v_tanggal + 1;
  end loop;

  update public.profiles p
  set snapshot_usang_sejak = case when v_lanjut then v_akhir + 1 else null end
  where p.user_id = v_user;

  return jsonb_build_object(
    'ok', true,
    'rebuilt', v_rebuilt,
    'dari', v_dari,
    'sampai', v_akhir,
    'warnings', v_warnings
  );
end;
$$;


-- ============================================================
-- RPC baca: dashboard, portofolio, grafik, perbandingan, realized
-- ============================================================

create or replace function public.rpc_ringkasan_dashboard(
  p_sekuritas_id uuid default null
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_result jsonb;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    );
  end if;

  if p_sekuritas_id is not null and not exists (
    select 1 from public.sekuritas s
    where s.user_id = v_user and s.id = p_sekuritas_id
  ) then
    return jsonb_build_object(
      'ok', false, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.'
    );
  end if;

  with pos as (
    select
      p.sekuritas_id,
      p.kode_saham,
      p.lembar,
      p.avg_cost,
      p.total_modal_beli,
      h.close_price,
      h.sumber,
      h.tanggal as tanggal_harga,
      coalesce(h.close_price, p.avg_cost) as harga_pakai,
      p.lembar * coalesce(h.close_price, p.avg_cost) as nilai_pasar
    from public.posisi_saham p
    left join lateral public.fn_harga_efektif(
      v_user, p.kode_saham, v_today
    ) h on true
    where p.user_id = v_user
      and p.lembar > 0
      and (p_sekuritas_id is null or p.sekuritas_id = p_sekuritas_id)
  ), kas as (
    select coalesce(sum(c.amount), 0)::numeric(20,2) as total
    from public.v_cash_ledger c
    where c.user_id = v_user
      and c.tanggal <= v_today
      and (p_sekuritas_id is null or c.sekuritas_id = p_sekuritas_id)
  ), broker as (
    select
      s.id,
      s.nama,
      coalesce((
        select sum(x.nilai_pasar) from pos x where x.sekuritas_id = s.id
      ), 0)::numeric(20,2) as nilai_porto,
      coalesce((
        select sum(c.amount) from public.v_cash_ledger c
        where c.user_id = v_user and c.sekuritas_id = s.id
          and c.tanggal <= v_today
      ), 0)::numeric(20,2) as nilai_kas
    from public.sekuritas s
    where s.user_id = v_user
      and s.is_aktif
      and (p_sekuritas_id is null or s.id = p_sekuritas_id)
  ), snap as (
    select sp.tanggal, sp.total
    from public.snapshot_portofolio sp
    where sp.user_id = v_user
      and sp.tanggal <= v_today
      and (
        (p_sekuritas_id is null and sp.sekuritas_id is null)
        or (p_sekuritas_id is not null and sp.sekuritas_id = p_sekuritas_id)
      )
    order by sp.tanggal desc
    limit 2
  ), angka as (
    select
      coalesce((select sum(nilai_pasar) from pos), 0)::numeric(20,2) as nilai_porto,
      (select total from kas) as nilai_kas,
      coalesce((
        select modal_disetor_cache from public.profiles where user_id = v_user
      ), 0)::numeric(20,2) as modal_disetor,
      coalesce((
        select sum(nilai_pasar - total_modal_beli) from pos
      ), 0)::numeric(20,2) as unrealized_pl,
      coalesce((
        select sum(a.realized_pl)
        from public.jual_lot_allocations a
        join public.transaksi t
          on t.id = a.trx_jual_id and t.user_id = a.user_id
        where a.user_id = v_user
          and a.tanggal_jual >= date_trunc('month', v_today)::date
          and a.tanggal_jual <= v_today
          and (p_sekuritas_id is null or t.sekuritas_id = p_sekuritas_id)
      ), 0) + coalesce((
        select sum(r.realized_pl)
        from public.realized_korporasi r
        join public.aksi_korporasi k
          on k.id = r.aksi_korporasi_id and k.user_id = r.user_id
        where r.user_id = v_user
          and k.tanggal_efektif >= date_trunc('month', v_today)::date
          and k.tanggal_efektif <= v_today
          and (p_sekuritas_id is null or r.sekuritas_id = p_sekuritas_id)
      ), 0) as realized_bulan_ini,
      coalesce((
        select sum(d.total_bersih)
        from public.dividen d
        where d.user_id = v_user
          and d.tipe = 'tunai'
          and d.tanggal_bayar >= date_trunc('year', v_today)::date
          and d.tanggal_bayar <= v_today
          and (p_sekuritas_id is null or d.sekuritas_id = p_sekuritas_id)
      ), 0)::numeric(20,2) as dividen_ytd,
      coalesce((
        select total from snap order by tanggal desc limit 1
      ), 0)::numeric(20,2) as snap_now,
      coalesce((
        select total from snap order by tanggal desc offset 1 limit 1
      ), 0)::numeric(20,2) as snap_prev,
      coalesce((
        select count(*) from pos x where x.close_price is null
      ), 0)::integer as posisi_fallback,
      coalesce((
        select sum(x.nilai_pasar) from pos x where x.close_price is null
      ), 0)::numeric(20,2) as nilai_fallback
  )
  select jsonb_build_object(
    'nilai_porto', a.nilai_porto,
    'nilai_kas', a.nilai_kas,
    'total_aset', round(a.nilai_porto + a.nilai_kas, 2),
    'modal_disetor', a.modal_disetor,
    'total_pl', round(a.nilai_porto + a.nilai_kas - a.modal_disetor, 2),
    'unrealized_pl', a.unrealized_pl,
    'realized_pl_bulan_ini', round(a.realized_bulan_ini, 2),
    'dividen_ytd', a.dividen_ytd,
    'perubahan_hari_ini', round(a.snap_now - a.snap_prev, 2),
    'perubahan_hari_ini_pct', case
      when a.snap_prev > 0
      then round((a.snap_now - a.snap_prev) / a.snap_prev * 100, 4)
      else 0
    end,
    'skor_disiplin', null,
    'skor_level', null,
    'skor_sample_size', 0,
    'harga_terakhir_tanggal', (
      select max(x.tanggal_harga) from pos x where x.close_price is not null
    ),
    'sumber_harga', case
      when exists (select 1 from pos x where x.close_price is null) then 'fallback'
      when exists (select 1 from pos x where x.sumber = 'manual') then 'manual'
      when exists (select 1 from pos x) then 'eod'
      else null
    end,
    'warning', case
      when exists (select 1 from pos x where x.close_price is null)
      then 'Sebagian harga memakai average cost (fallback).'
      else null
    end,
    'posisi_fallback', a.posisi_fallback,
    'nilai_fallback', a.nilai_fallback,
    'proporsi_fallback_pct', case
      when a.nilai_porto > 0
      then round(a.nilai_fallback / a.nilai_porto * 100, 2)
      else 0
    end,
    'per_broker', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sekuritas_id', b.id,
        'nama', b.nama,
        'nilai_porto', b.nilai_porto,
        'nilai_kas', b.nilai_kas,
        'total', round(b.nilai_porto + b.nilai_kas, 2)
      ) order by b.nama)
      from broker b
      where b.nilai_porto <> 0 or b.nilai_kas <> 0
    ), '[]'::jsonb)
  )
  into v_result
  from angka a;

  return v_result;
end;
$$;

create or replace function public.rpc_portofolio_detail(
  p_sekuritas_id uuid default null
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_result jsonb;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    );
  end if;

  if p_sekuritas_id is not null and not exists (
    select 1 from public.sekuritas s
    where s.user_id = v_user and s.id = p_sekuritas_id
  ) then
    return jsonb_build_object(
      'ok', false, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.'
    );
  end if;

  with pos as (
    select
      p.sekuritas_id,
      p.kode_saham,
      p.lembar,
      p.avg_cost,
      p.total_modal_beli,
      p.realized_pl,
      (
        select r.target_jual
        from public.rencana_trading r
        where r.user_id = v_user
          and r.sekuritas_id = p.sekuritas_id
          and r.kode_saham = p.kode_saham
          and r.status in ('aktif','sebagian')
        order by r.created_at desc
        limit 1
      ) as target,
      (
        select r.stop_loss
        from public.rencana_trading r
        where r.user_id = v_user
          and r.sekuritas_id = p.sekuritas_id
          and r.kode_saham = p.kode_saham
          and r.status in ('aktif','sebagian')
        order by r.created_at desc
        limit 1
      ) as stop,
      h.close_price,
      h.sumber,
      h.tanggal as tanggal_harga,
      coalesce(h.close_price, p.avg_cost) as harga_pakai,
      p.lembar * coalesce(h.close_price, p.avg_cost) as nilai_pasar
    from public.posisi_saham p
    left join lateral public.fn_harga_efektif(
      v_user, p.kode_saham, v_today
    ) h on true
    where p.user_id = v_user
      and p.lembar > 0
      and (p_sekuritas_id is null or p.sekuritas_id = p_sekuritas_id)
  ), total as (
    select coalesce(sum(nilai_pasar), 0)::numeric(20,2) as nilai
    from pos
  )
  select jsonb_build_object(
    'total_nilai_pasar', (select nilai from total),
    'total_modal', coalesce((select sum(total_modal_beli) from pos), 0),
    'posisi', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sekuritas_id', p.sekuritas_id,
        'broker_nama', sk.nama,
        'kode_saham', p.kode_saham,
        'nama_saham', sh.nama,
        'sektor', sh.sektor,
        'lembar', p.lembar,
        'avg_cost', p.avg_cost,
        'total_modal_beli', p.total_modal_beli,
        'realized_pl', p.realized_pl,
        'harga_terakhir', p.close_price,
        'harga_pakai', p.harga_pakai,
        'tanggal_harga', p.tanggal_harga,
        'sumber_harga', coalesce(p.sumber, 'fallback'),
        'nilai_pasar', round(p.nilai_pasar, 2),
        'unrealized_pl', round(p.nilai_pasar - p.total_modal_beli, 2),
        'unrealized_pl_pct', case
          when p.total_modal_beli > 0
          then round((p.nilai_pasar - p.total_modal_beli) / p.total_modal_beli * 100, 2)
          else 0
        end,
        'target', p.target,
        'stop', p.stop,
        'bobot_pct', case
          when (select nilai from total) > 0
          then round(p.nilai_pasar / (select nilai from total) * 100, 2)
          else 0
        end
      ) order by p.nilai_pasar desc, p.kode_saham)
      from pos p
      join public.sekuritas sk on sk.id = p.sekuritas_id
      join public.saham sh on sh.kode = p.kode_saham
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

create or replace function public.rpc_grafik_pertumbuhan(
  p_mulai date,
  p_sampai date default (now() at time zone 'Asia/Jakarta')::date,
  p_sekuritas_id uuid default null
) returns table (
  tanggal date,
  nilai numeric,
  return_pct numeric,
  twr_pct numeric,
  ihsg_return_pct numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with param as (
    select coalesce(
      p_sampai, (now() at time zone 'Asia/Jakarta')::date
    ) as sampai
  ), snap as (
    select sp.tanggal, sp.total as nilai
    from public.snapshot_portofolio sp
    where sp.user_id = auth.uid()
      and sp.tanggal >= p_mulai
      and sp.tanggal <= (select sampai from param)
      and (
        (p_sekuritas_id is null and sp.sekuritas_id is null)
        or (p_sekuritas_id is not null and sp.sekuritas_id = p_sekuritas_id)
      )
  ), flow as (
    select a.tanggal,
      sum(case when a.arah = 'masuk' then a.jumlah else -a.jumlah end) as cf
    from public.arus_dana a
    where a.user_id = auth.uid()
      and a.tipe in ('setoran', 'penarikan')
      and a.tanggal >= p_mulai
      and a.tanggal <= (select sampai from param)
      and (p_sekuritas_id is null or a.sekuritas_id = p_sekuritas_id)
    group by a.tanggal

    union all

    select tr.tanggal,
      -sum(al.lembar * al.harga_net) as cf
    from public.transfer_saham tr
    join public.transfer_lot_allocations al
      on al.transfer_id = tr.id and al.user_id = tr.user_id
    where tr.user_id = auth.uid()
      and tr.tanggal >= p_mulai
      and tr.tanggal <= (select sampai from param)
      and (p_sekuritas_id is null or tr.sekuritas_asal = p_sekuritas_id)
    group by tr.tanggal

    union all

    select tr.tanggal,
      sum(al.lembar * al.harga_net) as cf
    from public.transfer_saham tr
    join public.transfer_lot_allocations al
      on al.transfer_id = tr.id and al.user_id = tr.user_id
    where tr.user_id = auth.uid()
      and tr.tanggal >= p_mulai
      and tr.tanggal <= (select sampai from param)
      and (p_sekuritas_id is null or tr.sekuritas_tujuan = p_sekuritas_id)
    group by tr.tanggal
  ), flow_harian as (
    select f.tanggal, sum(f.cf)::numeric(20,2) as cf
    from flow f group by f.tanggal
  ), calc as (
    select
      s.tanggal,
      s.nilai,
      lag(s.nilai) over (order by s.tanggal) as prev,
      coalesce(f.cf, 0) as cf
    from snap s
    left join flow_harian f on f.tanggal = s.tanggal
  ), ret as (
    select
      c.tanggal, c.nilai, c.prev, c.cf,
      case
        when c.prev is not null and c.prev > 0
        then round((c.nilai - c.prev - c.cf) / c.prev * 100, 4)
        else null
      end as r
    from calc c
  ), twr as (
    select
      r.tanggal, r.nilai, r.r,
      case
        when r.r is null then null
        else round((exp(
          sum(ln(1 + r.r / 100)) filter (
            where r.r is not null and 1 + r.r / 100 > 0
          ) over (order by r.tanggal)
        ) - 1) * 100, 4)
      end as twr_pct
    from ret r
  ), ihsg_fill as (
    select
      t.tanggal,
      (
        select b.close
        from public.benchmark_ihsg b
        where b.tanggal <= t.tanggal
        order by b.tanggal desc
        limit 1
      ) as close_pakai
    from twr t
  ), ihsg as (
    select
      f.tanggal,
      round((f.close_pakai / lag(f.close_pakai) over (order by f.tanggal) - 1) * 100, 4)
        as r
    from ihsg_fill f
    where f.close_pakai is not null
  )
  select
    t.tanggal,
    t.nilai,
    t.r as return_pct,
    t.twr_pct,
    i.r as ihsg_return_pct
  from twr t
  left join ihsg i on i.tanggal = t.tanggal
  order by t.tanggal;
$$;

create or replace function public.rpc_perbandingan_broker(
  p_mulai date,
  p_sampai date default (now() at time zone 'Asia/Jakarta')::date
) returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with param as (
    select coalesce(
      p_sampai, (now() at time zone 'Asia/Jakarta')::date
    ) as sampai
  ), broker as (
    select s.id, s.nama
    from public.sekuritas s
    where s.user_id = auth.uid() and s.is_aktif
  ), snap as (
    select
      b.id,
      sp.tanggal,
      sp.total,
      lag(sp.total) over (partition by b.id order by sp.tanggal) as prev
    from broker b
    join public.snapshot_portofolio sp
      on sp.user_id = auth.uid() and sp.sekuritas_id = b.id
    where sp.tanggal >= p_mulai
      and sp.tanggal <= (select sampai from param)
  ), flow as (
    select a.sekuritas_id,
      a.tanggal,
      sum(case when a.arah = 'masuk' then a.jumlah else -a.jumlah end) as cf
    from public.arus_dana a
    where a.user_id = auth.uid()
      and a.tipe in ('setoran', 'penarikan')
      and a.tanggal >= p_mulai
      and a.tanggal <= (select sampai from param)
    group by a.sekuritas_id, a.tanggal

    union all

    select tr.sekuritas_asal,
      tr.tanggal,
      -sum(al.lembar * al.harga_net) as cf
    from public.transfer_saham tr
    join public.transfer_lot_allocations al
      on al.transfer_id = tr.id and al.user_id = tr.user_id
    where tr.user_id = auth.uid()
      and tr.tanggal >= p_mulai
      and tr.tanggal <= (select sampai from param)
    group by tr.sekuritas_asal, tr.tanggal

    union all

    select tr.sekuritas_tujuan,
      tr.tanggal,
      sum(al.lembar * al.harga_net) as cf
    from public.transfer_saham tr
    join public.transfer_lot_allocations al
      on al.transfer_id = tr.id and al.user_id = tr.user_id
    where tr.user_id = auth.uid()
      and tr.tanggal >= p_mulai
      and tr.tanggal <= (select sampai from param)
    group by tr.sekuritas_tujuan, tr.tanggal
  ), flow_harian as (
    select f.sekuritas_id, f.tanggal, sum(f.cf)::numeric(20,2) as cf
    from flow f
    group by f.sekuritas_id, f.tanggal
  ), calc as (
    select
      sn.id, sn.tanggal, sn.total, sn.prev,
      coalesce(f.cf, 0) as cf
    from snap sn
    left join flow_harian f
      on f.sekuritas_id = sn.id and f.tanggal = sn.tanggal
  ), twr as (
    select
      c.id,
      case
        when count(*) filter (where c.prev > 0) = 0 then null
        else round((exp(
          sum(ln(1 + (c.total - c.prev - c.cf) / c.prev)) filter (
            where c.prev > 0
              and 1 + (c.total - c.prev - c.cf) / c.prev > 0
          )
        ) - 1) * 100, 2)
      end as twr_pct
    from calc c
    group by c.id
  ), latest as (
    select distinct on (sp.sekuritas_id)
      sp.sekuritas_id, sp.nilai_porto, sp.nilai_kas, sp.total
    from public.snapshot_portofolio sp
    where sp.user_id = auth.uid()
      and sp.sekuritas_id is not null
      and sp.tanggal <= (select sampai from param)
    order by sp.sekuritas_id, sp.tanggal desc
  ), real as (
    select x.sekuritas_id, sum(x.realized)::numeric(20,2) as realized
    from (
      select t.sekuritas_id, sum(a.realized_pl) as realized
      from public.transaksi t
      join public.jual_lot_allocations a
        on a.trx_jual_id = t.id and a.user_id = t.user_id
      where t.user_id = auth.uid()
        and t.tipe = 'jual'
        and t.tanggal >= p_mulai
        and t.tanggal <= (select sampai from param)
      group by t.sekuritas_id

      union all

      select r.sekuritas_id, sum(r.realized_pl) as realized
      from public.realized_korporasi r
      join public.aksi_korporasi k
        on k.id = r.aksi_korporasi_id and k.user_id = r.user_id
      where r.user_id = auth.uid()
        and k.tanggal_efektif >= p_mulai
        and k.tanggal_efektif <= (select sampai from param)
      group by r.sekuritas_id
    ) x
    group by x.sekuritas_id
  )
  select jsonb_build_object(
    'periode', jsonb_build_object(
      'mulai', p_mulai,
      'sampai', (select sampai from param)
    ),
    'sekuritas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sekuritas_id', b.id,
        'nama', b.nama,
        'nilai_porto', coalesce(l.nilai_porto, 0),
        'nilai_kas', coalesce(l.nilai_kas, 0),
        'total_aset', coalesce(l.total, 0),
        'realized_pl', coalesce(r.realized, 0),
        'twr_pct', t.twr_pct
      ) order by b.nama)
      from broker b
      left join latest l on l.sekuritas_id = b.id
      left join real r on r.sekuritas_id = b.id
      left join twr t on t.id = b.id
    ), '[]'::jsonb)
  );
$$;

create or replace function public.rpc_realized_pl_periode(
  p_mulai date,
  p_sampai date,
  p_sekuritas_id uuid default null
) returns table (
  kode_saham text,
  jumlah_trade integer,
  total_lembar integer,
  total_realized numeric,
  win_count integer,
  loss_count integer,
  win_rate numeric,
  avg_holding_days numeric,
  total_realized_korporasi numeric,
  total_realized_gabungan numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with trx as (
    select
      t.kode_saham,
      t.id,
      t.lembar,
      sum(a.realized_pl) as realized,
      sum(a.lembar_dialokasikan * (t.tanggal - l.tanggal_beli))
        as holding_hari
    from public.transaksi t
    join public.jual_lot_allocations a
      on a.trx_jual_id = t.id and a.user_id = t.user_id
    join public.posisi_lots l
      on l.id = a.lot_id and l.user_id = a.user_id
    where t.user_id = auth.uid()
      and t.tipe = 'jual'
      and t.tanggal >= p_mulai
      and t.tanggal <= p_sampai
      and (p_sekuritas_id is null or t.sekuritas_id = p_sekuritas_id)
    group by t.kode_saham, t.id, t.lembar
  ), jual as (
    select
      x.kode_saham,
      count(*)::integer as jumlah_trade,
      sum(x.lembar)::integer as total_lembar,
      round(sum(x.realized), 2) as total_realized,
      count(*) filter (where x.realized > 0)::integer as win_count,
      count(*) filter (where x.realized < 0)::integer as loss_count,
      round(
        100.0 * count(*) filter (where x.realized > 0) / nullif(count(*), 0),
        2
      ) as win_rate,
      round(sum(x.holding_hari) / nullif(sum(x.lembar), 0), 2)
        as avg_holding_days
    from trx x
    group by x.kode_saham
  ), korporasi as (
    select
      k.kode_saham,
      round(sum(r.realized_pl), 2) as total
    from public.realized_korporasi r
    join public.aksi_korporasi k
      on k.id = r.aksi_korporasi_id and k.user_id = r.user_id
    where r.user_id = auth.uid()
      and k.tanggal_efektif >= p_mulai
      and k.tanggal_efektif <= p_sampai
      and (p_sekuritas_id is null or r.sekuritas_id = p_sekuritas_id)
    group by k.kode_saham
  )
  select
    coalesce(j.kode_saham, k.kode_saham) as kode_saham,
    coalesce(j.jumlah_trade, 0)::integer,
    coalesce(j.total_lembar, 0)::integer,
    coalesce(j.total_realized, 0)::numeric,
    coalesce(j.win_count, 0)::integer,
    coalesce(j.loss_count, 0)::integer,
    coalesce(j.win_rate, 0)::numeric,
    j.avg_holding_days,
    coalesce(k.total, 0)::numeric,
    round(coalesce(j.total_realized, 0) + coalesce(k.total, 0), 2)::numeric
  from jual j
  full outer join korporasi k on k.kode_saham = j.kode_saham
  order by 1;
$$;

-- ============================================================
-- Wrapper replay untuk RPC validasi (invoker tidak diberi akses
-- langsung ke fn_replay_core yang menerima p_user).
-- ============================================================

create or replace function public.fn_replay_validasi(p_sampai date)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.fn_replay_core(auth.uid(), p_sampai);
$$;

-- ============================================================
-- Validasi transaksi/transfer
-- ============================================================

create or replace function public.rpc_validasi_transaksi(
  p_tanggal date,
  p_kode text,
  p_tipe text,
  p_lembar integer,
  p_harga numeric,
  p_sekuritas_id uuid
) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_tipe text := lower(btrim(coalesce(p_tipe, '')));
  v_tersedia integer := null;
  v_valid boolean := true;
  v_warnings jsonb := '[]'::jsonb;
  v_plan jsonb := null;
  v_plan_rec record;
  v_pelajaran jsonb := '[]'::jsonb;
  v_duplikat boolean := false;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_user is null then
    return jsonb_build_object(
      'valid', false, 'lembar_tersedia', null, 'peringatan', jsonb_build_array(
        jsonb_build_object(
          'kode', 'FORBIDDEN', 'level', 'hard',
          'pesan', 'Sesi tidak valid. Silakan login ulang.'
        )
      ), 'rencana_aktif', null, 'pelajaran_lama', '[]'::jsonb, 'duplikat', false
    );
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'TANGGAL_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Tanggal tidak boleh kosong atau masa depan.'
    ));
  end if;

  if v_tipe not in ('beli', 'jual') then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'TIPE_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Tipe transaksi harus beli atau jual.'
    ));
  end if;

  if p_lembar is null or p_lembar <= 0 then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'LEMBAR_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Lembar harus lebih dari 0.'
    ));
  end if;

  if p_harga is null or p_harga <= 0 then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'HARGA_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Harga harus lebih dari 0.'
    ));
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'KODE_TIDAK_DIKENAL', 'level', 'hard',
      'pesan', 'Kode saham tidak dikenal: ' || v_kode
    ));
  end if;

  if p_sekuritas_id is null or not exists (
    select 1 from public.sekuritas s
    where s.id = p_sekuritas_id and s.user_id = v_user
  ) then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'BROKER_TIDAK_DITEMUKAN', 'level', 'hard',
      'pesan', 'Broker tidak ditemukan.'
    ));
  end if;

  if v_valid then
    begin
      perform public.fn_replay_validasi(p_tanggal);

      if v_tipe = 'jual' then
        select coalesce(sum(l.lembar_sisa), 0)::integer
          into v_tersedia
        from tmp_lots l
        where l.user_id = v_user
          and l.sekuritas_id = p_sekuritas_id
          and l.kode_saham = v_kode;

        if p_lembar > v_tersedia then
          v_valid := false;
          v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
            'kode', 'OVERSELL', 'level', 'hard',
            'pesan', 'Tersedia ' || v_tersedia || ' lembar ' || v_kode
              || ' per ' || p_tanggal || '.'
          ));
        end if;
      end if;
    exception
      when others then
        v_valid := false;
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'kode', 'REPLAY_ERROR', 'level', 'hard',
          'pesan', 'Data historis belum konsisten. Jalankan rekonsiliasi.'
        ));
    end;
  end if;

  select
    r.id, r.harga_rencana, r.target_jual, r.stop_loss,
    r.lembar_rencana, r.lembar_terealisasi
  into v_plan_rec
  from public.rencana_trading r
  where r.user_id = v_user
    and r.kode_saham = v_kode
    and (p_sekuritas_id is null or r.sekuritas_id = p_sekuritas_id)
    and r.arah = v_tipe
    and r.status in ('aktif', 'sebagian')
  order by r.created_at desc
  limit 1;

  if found then
    v_plan := jsonb_build_object(
      'id', v_plan_rec.id,
      'harga_rencana', v_plan_rec.harga_rencana,
      'target_jual', v_plan_rec.target_jual,
      'stop_loss', v_plan_rec.stop_loss,
      'lembar_rencana', v_plan_rec.lembar_rencana,
      'lembar_terealisasi', v_plan_rec.lembar_terealisasi
    );

    if v_plan_rec.target_jual is not null and p_harga > v_plan_rec.target_jual then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'kode', 'DI_ATAS_TARGET', 'level', 'soft',
        'pesan', 'Harga di atas target rencana. Tulis alasannya.'
      ));
    end if;

    if v_plan_rec.stop_loss is not null and p_harga < v_plan_rec.stop_loss then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'kode', 'DI_BAWAH_STOP', 'level', 'soft',
        'pesan', 'Harga di bawah stop loss rencana. Tulis alasannya.'
      ));
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'tanggal', r.updated_at::date,
    'catatan', r.evaluasi_akhir
  ) order by r.updated_at desc), '[]'::jsonb)
  into v_pelajaran
  from (
    select r2.updated_at, r2.evaluasi_akhir
    from public.rencana_trading r2
    where r2.user_id = v_user
      and r2.kode_saham = v_kode
      and r2.evaluasi_akhir is not null
      and length(btrim(r2.evaluasi_akhir)) > 0
    order by r2.updated_at desc
    limit 3
  ) r;

  select exists (
    select 1 from public.transaksi t
    where t.user_id = v_user
      and t.tanggal = p_tanggal
      and t.kode_saham = v_kode
      and t.tipe = v_tipe
      and t.sekuritas_id = p_sekuritas_id
      and t.lembar = p_lembar
      and t.harga = p_harga
  ) into v_duplikat;

  if v_duplikat then
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'DUPLIKAT', 'level', 'soft',
      'pesan', 'Transaksi dengan tanggal, broker, lembar, dan harga yang sama sudah ada.'
    ));
  end if;

  return jsonb_build_object(
    'valid', v_valid,
    'lembar_tersedia', v_tersedia,
    'peringatan', v_warnings,
    'rencana_aktif', v_plan,
    'pelajaran_lama', v_pelajaran,
    'duplikat', v_duplikat
  );
end;
$$;

create or replace function public.rpc_validasi_transfer(
  p_tanggal date,
  p_kode text,
  p_asal uuid,
  p_tujuan uuid,
  p_lembar integer
) returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_tersedia integer := 0;
  v_valid boolean := true;
  v_warnings jsonb := '[]'::jsonb;
  v_rincian jsonb := '[]'::jsonb;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_user is null then
    return jsonb_build_object(
      'valid', false, 'lembar_tersedia', 0, 'lembar_ditransfer', p_lembar,
      'rincian_fifo', '[]'::jsonb,
      'peringatan', jsonb_build_array(jsonb_build_object(
        'kode', 'FORBIDDEN', 'level', 'hard',
        'pesan', 'Sesi tidak valid. Silakan login ulang.'
      ))
    );
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'TANGGAL_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Tanggal tidak boleh kosong atau masa depan.'
    ));
  end if;

  if p_lembar is null or p_lembar <= 0 then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'LEMBAR_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Lembar transfer harus lebih dari 0.'
    ));
  end if;

  if p_asal is null or p_tujuan is null or p_asal = p_tujuan then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'BROKER_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Broker asal dan tujuan harus berbeda.'
    ));
  end if;

  if p_asal is not null and p_tujuan is not null and p_asal <> p_tujuan
     and (select count(*) from public.sekuritas s
          where s.user_id = v_user and s.id in (p_asal, p_tujuan)) <> 2 then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'BROKER_TIDAK_DITEMUKAN', 'level', 'hard',
      'pesan', 'Broker asal atau tujuan tidak ditemukan.'
    ));
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'KODE_TIDAK_DIKENAL', 'level', 'hard',
      'pesan', 'Kode saham tidak dikenal: ' || v_kode
    ));
  end if;

  if v_valid then
    begin
      perform public.fn_replay_validasi(p_tanggal);

      select coalesce(sum(l.lembar_sisa), 0)::integer
        into v_tersedia
      from tmp_lots l
      where l.user_id = v_user
        and l.sekuritas_id = p_asal
        and l.kode_saham = v_kode;

      if p_lembar > v_tersedia then
        v_valid := false;
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'kode', 'TRANSFER_INSUFFICIENT', 'level', 'hard',
          'pesan', 'Tersedia ' || v_tersedia || ' lembar ' || v_kode
            || ' di broker asal per ' || p_tanggal || '.'
        ));
      end if;

      with calon as (
        select
          l.id,
          l.tanggal_beli,
          l.harga_net,
          l.lembar_sisa,
          row_number() over (
            order by l.tanggal_beli, l.sumber_prioritas, l.sumber_seq, l.id
          ) as urut,
          coalesce(sum(l.lembar_sisa) over (
            order by l.tanggal_beli, l.sumber_prioritas, l.sumber_seq, l.id
            rows between unbounded preceding and 1 preceding
          ), 0) as sebelumnya
        from tmp_lots l
        where l.user_id = v_user
          and l.sekuritas_id = p_asal
          and l.kode_saham = v_kode
          and l.lembar_sisa > 0
      ), ambil as (
        select
          c.tanggal_beli,
          c.harga_net,
          c.urut,
          least(p_lembar - c.sebelumnya, c.lembar_sisa) as lembar
        from calon c
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'tanggal_beli', a.tanggal_beli,
        'lembar', a.lembar,
        'harga_net', a.harga_net
      ) order by a.urut), '[]'::jsonb)
      into v_rincian
      from ambil a
      where a.lembar > 0;
    exception
      when others then
        v_valid := false;
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'kode', 'REPLAY_ERROR', 'level', 'hard',
          'pesan', 'Data historis belum konsisten. Jalankan rekonsiliasi.'
        ));
    end;
  end if;

  return jsonb_build_object(
    'valid', v_valid,
    'lembar_tersedia', v_tersedia,
    'lembar_ditransfer', p_lembar,
    'rincian_fifo', v_rincian,
    'peringatan', v_warnings
  );
end;
$$;

-- ============================================================
-- RPC rekonsiliasi dan export JSON (Phase 1)
-- ============================================================

create or replace function public.rpc_rekonsiliasi()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_error jsonb := '[]'::jsonb;
  v_warning jsonb := '[]'::jsonb;
  v_row record;
  v_count integer := 0;
  v_stale date;
  v_temuan jsonb;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    );
  end if;

  -- 1. Lembar lot terbuka vs cache posisi.
  for v_row in
    with lot as (
      select l.sekuritas_id, l.kode_saham, sum(l.lembar_sisa)::integer as lembar
      from public.posisi_lots l
      where l.user_id = v_user
      group by l.sekuritas_id, l.kode_saham
    ), cache as (
      select p.sekuritas_id, p.kode_saham, p.lembar
      from public.posisi_saham p
      where p.user_id = v_user
    )
    select
      coalesce(l.sekuritas_id, c.sekuritas_id) as sekuritas_id,
      coalesce(l.kode_saham, c.kode_saham) as kode_saham,
      coalesce(l.lembar, 0) as lot_lembar,
      coalesce(c.lembar, 0) as cache_lembar
    from lot l
    full outer join cache c
      on c.sekuritas_id = l.sekuritas_id and c.kode_saham = l.kode_saham
    where coalesce(l.lembar, 0) <> coalesce(c.lembar, 0)
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'POSISI_LEMBAR_BEDA',
      'objek', v_row.kode_saham || ' / ' || coalesce((
        select s.nama from public.sekuritas s
        where s.id = v_row.sekuritas_id and s.user_id = v_user
      ), v_row.sekuritas_id::text),
      'expected', v_row.lot_lembar,
      'actual', v_row.cache_lembar,
      'selisih', v_row.cache_lembar - v_row.lot_lembar,
      'rekomendasi', 'Jalankan fn_recompute_user untuk membangun ulang cache dari event sumber.'
    ));
  end loop;

  -- 2. Modal lot terbuka vs cache posisi.
  for v_row in
    with lot as (
      select l.sekuritas_id, l.kode_saham, sum(l.modal_sisa)::numeric(20,2) as modal
      from public.posisi_lots l
      where l.user_id = v_user
      group by l.sekuritas_id, l.kode_saham
    ), cache as (
      select p.sekuritas_id, p.kode_saham, p.total_modal_beli
      from public.posisi_saham p
      where p.user_id = v_user
    )
    select
      coalesce(l.sekuritas_id, c.sekuritas_id) as sekuritas_id,
      coalesce(l.kode_saham, c.kode_saham) as kode_saham,
      coalesce(l.modal, 0) as lot_modal,
      coalesce(c.total_modal_beli, 0) as cache_modal
    from lot l
    full outer join cache c
      on c.sekuritas_id = l.sekuritas_id and c.kode_saham = l.kode_saham
    where coalesce(l.modal, 0) <> coalesce(c.total_modal_beli, 0)
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'MODAL_SISA_BEDA',
      'objek', v_row.kode_saham || ' / ' || coalesce((
        select s.nama from public.sekuritas s
        where s.id = v_row.sekuritas_id and s.user_id = v_user
      ), v_row.sekuritas_id::text),
      'expected', v_row.lot_modal,
      'actual', v_row.cache_modal,
      'selisih', v_row.cache_modal - v_row.lot_modal,
      'rekomendasi', 'modal_sisa adalah otoritatif. Bangun ulang cache, jangan mengubah modal lot.'
    ));
  end loop;

  -- 3. harga_net cache vs modal_sisa/lembar_sisa.
  for v_row in
    select
      l.id, l.sekuritas_id, l.kode_saham, l.lembar_sisa,
      l.modal_sisa, l.harga_net,
      round(l.modal_sisa / l.lembar_sisa, 4) as harga_hitung
    from public.posisi_lots l
    where l.user_id = v_user
      and l.lembar_sisa > 0
      and abs(l.harga_net - round(l.modal_sisa / l.lembar_sisa, 4)) > 0.0001
  loop
    v_warning := v_warning || jsonb_build_array(jsonb_build_object(
      'status', 'warning',
      'kode', 'HARGA_NET_BEDA',
      'objek', v_row.kode_saham || ' / lot ' || v_row.id::text,
      'expected', v_row.harga_hitung,
      'actual', v_row.harga_net,
      'selisih', v_row.harga_net - v_row.harga_hitung,
      'rekomendasi', 'harga_net hanya cache tampilan; bangun ulang dari modal_sisa.'
    ));
  end loop;

  -- 4. Realized jual + realized korporasi vs cache posisi.
  for v_row in
    with hitung as (
      select x.sekuritas_id, x.kode_saham, sum(x.realized)::numeric(20,2) as realized
      from (
        select l.sekuritas_id, l.kode_saham, a.realized_pl as realized
        from public.jual_lot_allocations a
        join public.posisi_lots l
          on l.id = a.lot_id and l.user_id = a.user_id
        where a.user_id = v_user

        union all

        select l.sekuritas_id, l.kode_saham, r.realized_pl
        from public.realized_korporasi r
        join public.posisi_lots l
          on l.id = r.lot_id and l.user_id = r.user_id
        where r.user_id = v_user
      ) x
      group by x.sekuritas_id, x.kode_saham
    ), cache as (
      select p.sekuritas_id, p.kode_saham, p.realized_pl
      from public.posisi_saham p
      where p.user_id = v_user
    )
    select
      coalesce(h.sekuritas_id, c.sekuritas_id) as sekuritas_id,
      coalesce(h.kode_saham, c.kode_saham) as kode_saham,
      coalesce(h.realized, 0) as hitung_realized,
      coalesce(c.realized_pl, 0) as cache_realized
    from hitung h
    full outer join cache c
      on c.sekuritas_id = h.sekuritas_id and c.kode_saham = h.kode_saham
    where coalesce(h.realized, 0) <> coalesce(c.realized_pl, 0)
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'REALIZED_BEDA',
      'objek', v_row.kode_saham || ' / ' || coalesce((
        select s.nama from public.sekuritas s
        where s.id = v_row.sekuritas_id and s.user_id = v_user
      ), v_row.sekuritas_id::text),
      'expected', v_row.hitung_realized,
      'actual', v_row.cache_realized,
      'selisih', v_row.cache_realized - v_row.hitung_realized,
      'rekomendasi', 'Bangun ulang replay; jangan mengoreksi realized cache secara manual.'
    ));
  end loop;

  -- 5. Selisih pembulatan per alokasi jual (target <= Rp0,01).
  for v_row in
    select
      a.id, a.trx_jual_id, a.lembar_dialokasikan, a.harga_jual_net,
      a.modal_keluar, a.realized_pl,
      round(a.lembar_dialokasikan * a.harga_jual_net, 2)
        - a.modal_keluar - a.realized_pl as selisih
    from public.jual_lot_allocations a
    where a.user_id = v_user
      and abs(
        round(a.lembar_dialokasikan * a.harga_jual_net, 2)
        - a.modal_keluar - a.realized_pl
      ) > 0.01
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'PEMBULATAN_ALOKASI',
      'objek', 'alokasi ' || v_row.id::text || ' / jual ' || v_row.trx_jual_id::text,
      'expected', 0,
      'actual', v_row.selisih,
      'selisih', v_row.selisih,
      'rekomendasi', 'Periksa rumus proceeds - modal_keluar pada replay.'
    ));
  end loop;

  -- 6. Jumlah lembar transfer vs alokasi lot.
  for v_row in
    select
      tr.id, tr.lembar,
      coalesce(sum(al.lembar), 0)::integer as alokasi,
      count(al.id)::integer as baris
    from public.transfer_saham tr
    left join public.transfer_lot_allocations al
      on al.transfer_id = tr.id and al.user_id = tr.user_id
    where tr.user_id = v_user
    group by tr.id, tr.lembar
    having coalesce(sum(al.lembar), 0) <> tr.lembar
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'TRANSFER_LEMBAR_BEDA',
      'objek', 'transfer ' || v_row.id::text,
      'expected', v_row.lembar,
      'actual', v_row.alokasi,
      'selisih', v_row.alokasi - v_row.lembar,
      'rekomendasi', 'Bangun ulang replay transfer; pastikan dua kaki seimbang.'
    ));
  end loop;

  -- 7. Validitas lot asal/tujuan pada alokasi transfer.
  for v_row in
    select al.id, al.transfer_id
    from public.transfer_lot_allocations al
    join public.transfer_saham tr
      on tr.id = al.transfer_id and tr.user_id = al.user_id
    left join public.posisi_lots la
      on la.id = al.lot_asal_id and la.user_id = al.user_id
    left join public.posisi_lots lt
      on lt.id = al.lot_tujuan_id and lt.user_id = al.user_id
    where al.user_id = v_user
      and (
        la.id is null or lt.id is null
        or la.sekuritas_id <> tr.sekuritas_asal
        or lt.sekuritas_id <> tr.sekuritas_tujuan
        or la.kode_saham <> tr.kode_saham
        or lt.kode_saham <> tr.kode_saham
      )
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'TRANSFER_LOT_TIDAK_VALID',
      'objek', 'alokasi ' || v_row.id::text || ' / transfer ' || v_row.transfer_id::text,
      'expected', 'lot asal dan tujuan sesuai broker serta kode saham',
      'actual', 'lot hilang atau broker/kode tidak cocok',
      'selisih', null,
      'rekomendasi', 'Jalankan replay transfer dari event sumber.'
    ));
  end loop;

  -- 8. Cost basis split sebelum vs sesudah (termasuk pecahan).
  for v_row in
    select
      a.aksi_korporasi_id,
      sum(a.modal_sebelum)::numeric(20,2) as sebelum,
      (sum(a.modal_sesudah) + sum(a.modal_pecahan))::numeric(20,2) as sesudah
    from public.aksi_korporasi_lot_allocations a
    where a.user_id = v_user
    group by a.aksi_korporasi_id
    having abs(sum(a.modal_sebelum) - sum(a.modal_sesudah) - sum(a.modal_pecahan)) > 0.01
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'SPLIT_MODAL_BEDA',
      'objek', 'aksi korporasi ' || v_row.aksi_korporasi_id::text,
      'expected', v_row.sebelum,
      'actual', v_row.sesudah,
      'selisih', v_row.sesudah - v_row.sebelum,
      'rekomendasi', 'Cost basis total harus tetap; periksa modal_sesudah dan modal_pecahan.'
    ));
  end loop;

  -- 9. Konsistensi realized korporasi.
  for v_row in
    select
      r.id, r.realized_pl, r.nilai_kompensasi, r.modal_pecahan,
      round(r.lembar_pecahan * r.harga_kompensasi, 2) as nilai_hitung
    from public.realized_korporasi r
    where r.user_id = v_user
      and (
        abs(r.nilai_kompensasi - round(r.lembar_pecahan * r.harga_kompensasi, 2)) > 0.01
        or abs(r.realized_pl - (r.nilai_kompensasi - r.modal_pecahan)) > 0.01
      )
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'REALIZED_KORPORASI_BEDA',
      'objek', 'realized korporasi ' || v_row.id::text,
      'expected', v_row.nilai_hitung - v_row.modal_pecahan,
      'actual', v_row.realized_pl,
      'selisih', v_row.realized_pl - (v_row.nilai_hitung - v_row.modal_pecahan),
      'rekomendasi', 'Bangun ulang replay aksi korporasi.'
    ));
  end loop;

  -- 10. Snapshot total vs jumlah snapshot per broker.
  for v_row in
    select
      t.tanggal, t.nilai_porto, t.nilai_kas,
      coalesce(sum(b.nilai_porto), 0)::numeric(20,2) as porto_broker,
      coalesce(sum(b.nilai_kas), 0)::numeric(20,2) as kas_broker
    from public.snapshot_portofolio t
    left join public.snapshot_portofolio b
      on b.user_id = t.user_id
     and b.tanggal = t.tanggal
     and b.sekuritas_id is not null
    where t.user_id = v_user
      and t.sekuritas_id is null
    group by t.tanggal, t.nilai_porto, t.nilai_kas
    having t.nilai_porto <> coalesce(sum(b.nilai_porto), 0)
        or t.nilai_kas <> coalesce(sum(b.nilai_kas), 0)
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'SNAPSHOT_TOTAL_BEDA',
      'objek', 'snapshot ' || v_row.tanggal::text,
      'expected', jsonb_build_object(
        'nilai_porto', v_row.porto_broker,
        'nilai_kas', v_row.kas_broker
      ),
      'actual', jsonb_build_object(
        'nilai_porto', v_row.nilai_porto,
        'nilai_kas', v_row.nilai_kas
      ),
      'selisih', jsonb_build_object(
        'nilai_porto', v_row.nilai_porto - v_row.porto_broker,
        'nilai_kas', v_row.nilai_kas - v_row.kas_broker
      ),
      'rekomendasi', 'Bangun ulang snapshot tanggal tersebut.'
    ));
  end loop;

  -- 10b. Snapshot broker tanpa baris total pada tanggal yang sama.
  for v_row in
    select
      b.tanggal,
      sum(b.nilai_porto)::numeric(20,2) as porto,
      sum(b.nilai_kas)::numeric(20,2) as kas
    from public.snapshot_portofolio b
    where b.user_id = v_user
      and b.sekuritas_id is not null
      and not exists (
        select 1 from public.snapshot_portofolio t
        where t.user_id = b.user_id
          and t.tanggal = b.tanggal
          and t.sekuritas_id is null
      )
    group by b.tanggal
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'SNAPSHOT_TOTAL_HILANG',
      'objek', 'snapshot ' || v_row.tanggal::text,
      'expected', jsonb_build_object(
        'nilai_porto', v_row.porto,
        'nilai_kas', v_row.kas
      ),
      'actual', null,
      'selisih', null,
      'rekomendasi', 'Bangun ulang snapshot tanggal tersebut.'
    ));
  end loop;

  -- 11. Modal disetor cache vs setoran - penarikan.
  for v_row in
    select
      p.modal_disetor_cache,
      coalesce(sum(case
        when a.tipe = 'setoran' then a.jumlah
        when a.tipe = 'penarikan' then -a.jumlah
        else 0
      end), 0)::numeric(20,2) as hitung
    from public.profiles p
    left join public.arus_dana a on a.user_id = p.user_id
    where p.user_id = v_user
    group by p.modal_disetor_cache
    having p.modal_disetor_cache <> coalesce(sum(case
      when a.tipe = 'setoran' then a.jumlah
      when a.tipe = 'penarikan' then -a.jumlah
      else 0
    end), 0)
  loop
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'MODAL_DISETOR_BEDA',
      'objek', 'profiles.modal_disetor_cache',
      'expected', v_row.hitung,
      'actual', v_row.modal_disetor_cache,
      'selisih', v_row.modal_disetor_cache - v_row.hitung,
      'rekomendasi', 'Trigger modal disetor akan memperbaiki cache saat arus_dana berubah.'
    ));
  end loop;

  -- 12. Referensi kepemilikan lintas user.
  select count(*) into v_count
  from public.transaksi t
  where t.user_id = v_user
    and (
      not exists (
        select 1 from public.sekuritas s
        where s.id = t.sekuritas_id and s.user_id = t.user_id
      )
      or (
        t.rencana_id is not null and not exists (
          select 1 from public.rencana_trading r
          where r.id = t.rencana_id and r.user_id = t.user_id
        )
      )
      or (
        t.import_batch_id is not null and not exists (
          select 1 from public.import_batches b
          where b.id = t.import_batch_id and b.user_id = t.user_id
        )
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_TRANSAKSI',
      'objek', 'transaksi',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Periksa FK kepemilikan; jangan menambal dengan UPDATE manual.'
    ));
  end if;

  select count(*) into v_count
  from public.arus_dana a
  where a.user_id = v_user
    and not exists (
      select 1 from public.sekuritas s
      where s.id = a.sekuritas_id and s.user_id = a.user_id
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_ARUS_DANA',
      'objek', 'arus_dana',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Periksa FK kepemilikan arus dana.'
    ));
  end if;

  select count(*) into v_count
  from public.dividen d
  where d.user_id = v_user
    and not exists (
      select 1 from public.sekuritas s
      where s.id = d.sekuritas_id and s.user_id = d.user_id
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_DIVIDEN',
      'objek', 'dividen',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Periksa FK kepemilikan dividen.'
    ));
  end if;

  select count(*) into v_count
  from public.transfer_saham tr
  where tr.user_id = v_user
    and (
      not exists (
        select 1 from public.sekuritas s
        where s.id = tr.sekuritas_asal and s.user_id = tr.user_id
      )
      or not exists (
        select 1 from public.sekuritas s
        where s.id = tr.sekuritas_tujuan and s.user_id = tr.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_TRANSFER',
      'objek', 'transfer_saham',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Periksa FK kepemilikan broker asal dan tujuan.'
    ));
  end if;

  select count(*) into v_count
  from public.posisi_lots l
  where l.user_id = v_user
    and not exists (
      select 1 from public.sekuritas s
      where s.id = l.sekuritas_id and s.user_id = l.user_id
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_POSISI_LOTS',
      'objek', 'posisi_lots',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay dari event sumber.'
    ));
  end if;

  select count(*) into v_count
  from public.posisi_saham p
  where p.user_id = v_user
    and not exists (
      select 1 from public.sekuritas s
      where s.id = p.sekuritas_id and s.user_id = p.user_id
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_POSISI_SAHAM',
      'objek', 'posisi_saham',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay dari event sumber.'
    ));
  end if;

  select count(*) into v_count
  from public.jual_lot_allocations a
  where a.user_id = v_user
    and (
      not exists (
        select 1 from public.transaksi t
        where t.id = a.trx_jual_id and t.user_id = a.user_id
      )
      or not exists (
        select 1 from public.posisi_lots l
        where l.id = a.lot_id and l.user_id = a.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_ALOKASI_JUAL',
      'objek', 'jual_lot_allocations',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay dari event sumber.'
    ));
  end if;

  select count(*) into v_count
  from public.transfer_lot_allocations al
  where al.user_id = v_user
    and (
      not exists (
        select 1 from public.transfer_saham tr
        where tr.id = al.transfer_id and tr.user_id = al.user_id
      )
      or not exists (
        select 1 from public.posisi_lots l
        where l.id = al.lot_asal_id and l.user_id = al.user_id
      )
      or not exists (
        select 1 from public.posisi_lots l
        where l.id = al.lot_tujuan_id and l.user_id = al.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_ALOKASI_TRANSFER',
      'objek', 'transfer_lot_allocations',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay transfer.'
    ));
  end if;

  select count(*) into v_count
  from public.aksi_korporasi_lot_allocations a
  where a.user_id = v_user
    and (
      not exists (
        select 1 from public.aksi_korporasi k
        where k.id = a.aksi_korporasi_id and k.user_id = a.user_id
      )
      or not exists (
        select 1 from public.posisi_lots l
        where l.id = a.lot_id and l.user_id = a.user_id
      )
      or not exists (
        select 1 from public.sekuritas s
        where s.id = a.sekuritas_id and s.user_id = a.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_ALOKASI_AKSI',
      'objek', 'aksi_korporasi_lot_allocations',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay aksi korporasi.'
    ));
  end if;

  select count(*) into v_count
  from public.realized_korporasi r
  where r.user_id = v_user
    and (
      not exists (
        select 1 from public.aksi_korporasi k
        where k.id = r.aksi_korporasi_id and k.user_id = r.user_id
      )
      or not exists (
        select 1 from public.posisi_lots l
        where l.id = r.lot_id and l.user_id = r.user_id
      )
      or not exists (
        select 1 from public.sekuritas s
        where s.id = r.sekuritas_id and s.user_id = r.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_REALIZED_KORPORASI',
      'objek', 'realized_korporasi',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang replay aksi korporasi.'
    ));
  end if;

  select count(*) into v_count
  from public.aksi_korporasi_kompensasi k
  where k.user_id = v_user
    and (
      not exists (
        select 1 from public.aksi_korporasi a
        where a.id = k.aksi_korporasi_id and a.user_id = k.user_id
      )
      or not exists (
        select 1 from public.sekuritas s
        where s.id = k.sekuritas_id and s.user_id = k.user_id
      )
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_KOMPENSASI',
      'objek', 'aksi_korporasi_kompensasi',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Periksa FK kepemilikan kompensasi.'
    ));
  end if;

  select count(*) into v_count
  from public.snapshot_portofolio s
  where s.user_id = v_user
    and s.sekuritas_id is not null
    and not exists (
      select 1 from public.sekuritas sk
      where sk.id = s.sekuritas_id and sk.user_id = s.user_id
    );
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'OWNERSHIP_SNAPSHOT',
      'objek', 'snapshot_portofolio',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Bangun ulang snapshot.'
    ));
  end if;

  -- 13. Snapshot duplikat (unique index seharusnya mencegah).
  select count(*) into v_count
  from (
    select 1
    from public.snapshot_portofolio s
    where s.user_id = v_user
    group by s.tanggal, s.sekuritas_id
    having count(*) > 1
  ) x;
  if v_count > 0 then
    v_error := v_error || jsonb_build_array(jsonb_build_object(
      'status', 'error',
      'kode', 'SNAPSHOT_DUPLIKAT',
      'objek', 'snapshot_portofolio',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Hapus duplikat melalui prosedur rebuild snapshot, bukan DELETE manual.'
    ));
  end if;

  -- 14. Kompensasi pecahan yang belum selesai.
  select count(*) into v_count
  from public.aksi_korporasi_lot_allocations a
  where a.user_id = v_user and a.status <> 'selesai';
  if v_count > 0 then
    v_warning := v_warning || jsonb_build_array(jsonb_build_object(
      'status', 'warning',
      'kode', 'KOMPENSASI_PENDING',
      'objek', 'aksi_korporasi_lot_allocations',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Input harga kompensasi pecahan agar realized korporasi terbentuk.'
    ));
  end if;

  -- 15. Posisi aktif tanpa harga efektif.
  select count(*) into v_count
  from public.posisi_saham p
  where p.user_id = v_user
    and p.lembar > 0
    and not exists (
      select 1 from public.fn_harga_efektif(v_user, p.kode_saham, v_today)
    );
  if v_count > 0 then
    v_warning := v_warning || jsonb_build_array(jsonb_build_object(
      'status', 'warning',
      'kode', 'HARGA_FALLBACK',
      'objek', 'posisi_saham',
      'expected', 0,
      'actual', v_count,
      'selisih', v_count,
      'rekomendasi', 'Input harga manual atau muat harga EOD; avg_cost hanya fallback tampilan.'
    ));
  end if;

  -- 16. Kalender bursa belum terverifikasi.
  select count(*) into v_count
  from public.hari_bursa hb
  where hb.tanggal between date_trunc('year', v_today)::date
    and (date_trunc('year', v_today) + interval '1 year - 1 day')::date
    and hb.verified_at is not null;
  if v_count = 0 then
    v_warning := v_warning || jsonb_build_array(jsonb_build_object(
      'status', 'warning',
      'kode', 'KALENDER_BELUM_TERVERIFIKASI',
      'objek', 'hari_bursa',
      'expected', 'kalender BEI terverifikasi',
      'actual', 'fallback Senin-Jumat',
      'selisih', null,
      'rekomendasi', 'Muat kalender resmi BEI sebelum memakai skor/reminder sebagai acuan final.'
    ));
  end if;

  -- 17. Penanda snapshot usang.
  select p.snapshot_usang_sejak into v_stale
  from public.profiles p
  where p.user_id = v_user;

  if v_stale is not null then
    v_warning := v_warning || jsonb_build_array(jsonb_build_object(
      'status', 'warning',
      'kode', 'SNAPSHOT_USANG',
      'objek', 'profiles.snapshot_usang_sejak',
      'expected', null,
      'actual', v_stale,
      'selisih', null,
      'rekomendasi', 'Jalankan rpc_bangun_ulang_snapshot sampai penanda kosong.'
    ));
  end if;

  v_temuan := v_error || v_warning;

  return jsonb_build_object(
    'ok', true,
    'status', case
      when jsonb_array_length(v_error) > 0 then 'error'
      when jsonb_array_length(v_warning) > 0 then 'warning'
      else 'ok'
    end,
    'diperiksa_pada', to_char(
      now() at time zone 'Asia/Jakarta',
      'YYYY-MM-DD"T"HH24:MI:SS"+07:00"'
    ),
    'jumlah_error', jsonb_array_length(v_error),
    'jumlah_warning', jsonb_array_length(v_warning),
    'jumlah_temuan', jsonb_array_length(v_temuan),
    'temuan', v_temuan
  );
end;
$$;

create or replace function public.rpc_export_json()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when auth.uid() is null then jsonb_build_object(
      'ok', false,
      'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    )
    else jsonb_build_object(
      'schema_version', '3.3',
      'exported_at', to_char(
        now() at time zone 'Asia/Jakarta',
        'YYYY-MM-DD"T"HH24:MI:SS"+07:00"'
      ),
      'tables', jsonb_build_object(
        'profiles', coalesce((
          select jsonb_agg(to_jsonb(p) order by p.created_at)
          from public.profiles p
          where p.user_id = auth.uid()
        ), '[]'::jsonb),
        'saham', coalesce((
          select jsonb_agg(to_jsonb(s) order by s.kode)
          from public.saham s
        ), '[]'::jsonb),
        'sekuritas', coalesce((
          select jsonb_agg(to_jsonb(s) order by s.created_at, s.id)
          from public.sekuritas s
          where s.user_id = auth.uid()
        ), '[]'::jsonb),
        'import_batches', coalesce((
          select jsonb_agg(to_jsonb(b) order by b.created_at, b.id)
          from public.import_batches b
          where b.user_id = auth.uid()
        ), '[]'::jsonb),
        'rencana_trading', coalesce((
          select jsonb_agg(to_jsonb(r) order by r.created_at, r.id)
          from public.rencana_trading r
          where r.user_id = auth.uid()
        ), '[]'::jsonb),
        'transaksi', coalesce((
          select jsonb_agg(to_jsonb(t) order by t.seq)
          from public.transaksi t
          where t.user_id = auth.uid()
        ), '[]'::jsonb),
        'arus_dana', coalesce((
          select jsonb_agg(to_jsonb(a) order by a.created_at, a.id)
          from public.arus_dana a
          where a.user_id = auth.uid()
        ), '[]'::jsonb),
        'dividen', coalesce((
          select jsonb_agg(to_jsonb(d) order by d.seq)
          from public.dividen d
          where d.user_id = auth.uid()
        ), '[]'::jsonb),
        'aksi_korporasi', coalesce((
          select jsonb_agg(to_jsonb(k) order by k.seq)
          from public.aksi_korporasi k
          where k.user_id = auth.uid()
        ), '[]'::jsonb),
        'aksi_korporasi_kompensasi', coalesce((
          select jsonb_agg(to_jsonb(k) order by k.created_at, k.id)
          from public.aksi_korporasi_kompensasi k
          where k.user_id = auth.uid()
        ), '[]'::jsonb),
        'transfer_saham', coalesce((
          select jsonb_agg(to_jsonb(t) order by t.seq)
          from public.transfer_saham t
          where t.user_id = auth.uid()
        ), '[]'::jsonb),
        'watchlist', coalesce((
          select jsonb_agg(to_jsonb(w) order by w.urutan, w.kode_saham)
          from public.watchlist w
          where w.user_id = auth.uid()
        ), '[]'::jsonb),
        'harga_manual', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.kode_saham, h.tanggal)
          from public.harga_manual h
          where h.user_id = auth.uid()
        ), '[]'::jsonb),
        'harga_harian', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.kode_saham, h.tanggal)
          from public.harga_harian h
        ), '[]'::jsonb),
        'benchmark_ihsg', coalesce((
          select jsonb_agg(to_jsonb(b) order by b.tanggal)
          from public.benchmark_ihsg b
        ), '[]'::jsonb),
        'hari_bursa', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.tanggal)
          from public.hari_bursa h
        ), '[]'::jsonb),
        'notifikasi', coalesce((
          select jsonb_agg(to_jsonb(n) order by n.created_at, n.id)
          from public.notifikasi n
          where n.user_id = auth.uid()
        ), '[]'::jsonb),
        'reminder_dismissed', coalesce((
          select jsonb_agg(to_jsonb(r) order by r.tanggal, r.id)
          from public.reminder_dismissed r
          where r.user_id = auth.uid()
        ), '[]'::jsonb),
        'log_perubahan', coalesce((
          select jsonb_agg(to_jsonb(l) order by l.created_at, l.id)
          from public.log_perubahan l
          where l.user_id = auth.uid()
        ), '[]'::jsonb),
        'catatan', 'posisi_lots, alokasi lot, realized_korporasi, posisi_saham, dan snapshot_portofolio tidak diexport; dibangun ulang saat restore.'
      )
    )
  end;
$$;
