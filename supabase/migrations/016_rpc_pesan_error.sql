-- ============================================================
-- 016_rpc_pesan_error.sql
-- Jurnal Saham IDX — Personal Edition
--
-- Melengkapi pesan error rpc_transaksi_hapus, rpc_transfer_simpan,
-- dan rpc_transfer_hapus agar menyertakan detail exception (v_msg).
-- rpc_transaksi_simpan sudah diperbarui di 014_rpc_reminder_notifikasi.sql.
-- create or replace dengan signature sama; grant dari 009 tetap berlaku.
-- ============================================================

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
        'message', 'Transaksi tidak dapat dihapus: ' || v_msg,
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
        'message', 'Transfer ditolak: ' || v_msg,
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
        'message', 'Transfer tidak dapat dihapus: ' || v_msg,
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', p_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;
