-- ============================================================
-- 013_rpc_impor.sql
-- Jurnal Saham IDX — Personal Edition
-- RPC impor transaksi batch + pembatalan batch.
-- Spec v3.3 §10, Prompt 13.
--
-- Catatan:
-- - Validasi semua baris dulu; error hard -> tidak ada insert.
-- - Duplikat (external_id/client_request_id/exact match) dilewati (warning).
-- - Insert batch + transaksi dalam satu subtransaksi; trigger replay
--   pada transaksi berjalan otomatis setelah statement insert/delete.
-- - Maks 500 baris per panggilan; idempotency_key mencegah impor ganda.
-- - Tanggal selalu divalidasi terhadap zona Asia/Jakarta.
-- ============================================================

-- ============================================================
-- rpc_impor_transaksi
-- ============================================================

create or replace function public.rpc_impor_transaksi(
  p_baris jsonb,
  p_sumber text default null,
  p_idempotency_key text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_key text := btrim(coalesce(p_idempotency_key, ''));
  v_sumber text := left(coalesce(nullif(btrim(p_sumber), ''), 'manual'), 80);
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_total integer;
  v_batch_id uuid;
  v_existing record;
  v_errors jsonb := '[]'::jsonb;
  v_valid_rows jsonb := '[]'::jsonb;
  v_row jsonb;
  v_idx integer;
  v_baris integer;
  v_row_ok boolean;
  v_fee_ok boolean;
  v_error_rows integer := 0;
  v_skip_count integer := 0;
  v_sukses integer := 0;
  v_tanggal date;
  v_kode text;
  v_tipe text;
  v_lembar integer;
  v_harga numeric;
  v_fee_input numeric;
  v_fee numeric;
  v_sek uuid;
  v_fee_beli numeric;
  v_fee_jual numeric;
  v_def_beli numeric;
  v_def_jual numeric;
  v_alasan text;
  v_alasan_detail text;
  v_catatan text;
  v_ext text;
  v_crid text;
  v_sumber_beli text;
  v_num numeric;
  v_text text;
  v_duplikat boolean;
  v_row_key text;
  v_seen_keys text[] := array[]::text[];
  v_seen_ext text[] := array[]::text[];
  v_seen_crid text[] := array[]::text[];
  v_msg text;
  v_code text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'batch_id', null, 'total', 0, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  if v_key = '' then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'idempotency_key wajib diisi.',
      'batch_id', null, 'total', 0, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  if length(v_key) > 160 then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'idempotency_key maksimal 160 karakter.',
      'batch_id', null, 'total', 0, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  if p_baris is null or jsonb_typeof(p_baris) <> 'array' then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'Data baris harus berupa array JSON.',
      'batch_id', null, 'total', 0, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  v_total := jsonb_array_length(p_baris);

  if v_total = 0 then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tidak ada baris untuk diimpor.',
      'batch_id', null, 'total', 0, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  if v_total > 500 then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'Maksimal 500 baris per impor. Pecah file menjadi beberapa batch.',
      'batch_id', null, 'total', v_total, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', 0, 'errors', '[]'::jsonb, 'warnings', '[]'::jsonb,
      'duplicate_batch', false
    );
  end if;

  -- Idempotensi: batch dengan kunci yang sama tidak diproses ulang.
  select b.id, b.jumlah_baris, b.sukses, b.gagal, b.status
    into v_existing
  from public.import_batches b
  where b.user_id = v_user
    and b.idempotency_key = v_key;

  if found then
    return jsonb_build_object(
      'ok', true, 'error_code', null,
      'message', 'Batch dengan kunci idempotensi ini sudah pernah diproses.',
      'batch_id', v_existing.id,
      'total', v_existing.jumlah_baris,
      'sukses', v_existing.sukses,
      'gagal', v_existing.gagal,
      'dilewati_duplikat', 0,
      'errors', '[]'::jsonb,
      'warnings', jsonb_build_array('DUPLICATE_BATCH'),
      'duplicate_batch', true
    );
  end if;

  for v_idx in 0 .. v_total - 1 loop
    v_row := p_baris -> v_idx;
    v_row_ok := true;
    v_fee_ok := true;
    v_baris := v_idx + 1;

    v_tanggal := null;
    v_kode := '';
    v_tipe := '';
    v_lembar := null;
    v_harga := null;
    v_fee_input := null;
    v_fee := null;
    v_sek := null;
    v_fee_beli := null;
    v_fee_jual := null;
    v_def_beli := null;
    v_def_jual := null;
    v_alasan := null;
    v_alasan_detail := null;
    v_catatan := null;
    v_ext := null;
    v_crid := null;
    v_sumber_beli := 'pasar';

    if v_row is null or jsonb_typeof(v_row) <> 'object' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Baris harus berupa objek data.'
      ));
      v_error_rows := v_error_rows + 1;
      continue;
    end if;

    if coalesce(v_row->>'baris', '') ~ '^\d+$' then
      v_baris := (v_row->>'baris')::integer;
    end if;

    v_kode := upper(btrim(coalesce(v_row->>'kode', '')));
    v_tipe := lower(btrim(coalesce(v_row->>'tipe', '')));

    -- Tanggal
    v_text := btrim(coalesce(v_row->>'tanggal', ''));
    if v_text = '' then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Tanggal wajib diisi.'
      ));
    else
      begin
        v_tanggal := v_text::date;
        if v_tanggal > v_today then
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'Tanggal tidak boleh masa depan.'
          ));
        elsif v_tanggal < date '2000-01-01' then
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'Tanggal tidak valid.'
          ));
        end if;
      exception when others then
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'Tanggal tidak valid: ' || v_text
        ));
      end;
    end if;

    -- Kode saham
    if v_kode = '' then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Kode saham wajib diisi.'
      ));
    elsif not exists (select 1 from public.saham sh where sh.kode = v_kode) then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Kode saham tidak dikenal: ' || v_kode
      ));
    end if;

    -- Tipe
    if v_tipe not in ('beli', 'jual') then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Tipe transaksi harus beli atau jual.'
      ));
    end if;

    -- Lembar
    v_text := btrim(coalesce(v_row->>'lembar', ''));
    if v_text = '' then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Lembar wajib diisi.'
      ));
    else
      begin
        v_num := v_text::numeric;
        if v_num <= 0 or v_num <> trunc(v_num) or v_num > 2147483647 then
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'Lembar harus bilangan bulat lebih dari 0.'
          ));
        else
          v_lembar := v_num::integer;
        end if;
      exception when others then
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'Lembar harus bilangan bulat lebih dari 0.'
        ));
      end;
    end if;

    -- Harga
    v_text := btrim(coalesce(v_row->>'harga', ''));
    if v_text = '' then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Harga wajib diisi.'
      ));
    else
      begin
        v_harga := v_text::numeric;
        if v_harga <= 0 then
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'Harga harus lebih dari 0.'
          ));
        end if;
      exception when others then
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'Harga harus berupa angka lebih dari 0.'
        ));
      end;
    end if;

    -- Broker (sekuritas milik user)
    v_text := btrim(coalesce(v_row->>'sekuritas_id', ''));
    if v_text = '' then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Broker (sekuritas_id) wajib diisi.'
      ));
    else
      begin
        v_sek := v_text::uuid;
      exception when others then
        v_sek := null;
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'ID broker tidak valid.'
        ));
      end;

      if v_sek is not null then
        select s.fee_beli, s.fee_jual, p.fee_default_beli, p.fee_default_jual
          into v_fee_beli, v_fee_jual, v_def_beli, v_def_jual
        from public.sekuritas s
        join public.profiles p on p.user_id = s.user_id
        where s.id = v_sek and s.user_id = v_user;

        if not found then
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'Broker tidak ditemukan atau bukan milik Anda.'
          ));
        end if;
      end if;
    end if;

    -- Sumber beli
    v_sumber_beli := case
      when v_tipe = 'jual' then 'pasar'
      else coalesce(nullif(lower(btrim(coalesce(v_row->>'sumber_beli', ''))), ''), 'pasar')
    end;
    if v_sumber_beli not in ('pasar', 'ipo', 'hmetd') then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'Sumber beli tidak dikenal.'
      ));
    end if;

    -- Fee
    v_text := btrim(coalesce(v_row->>'fee_pct', ''));
    if v_text <> '' then
      begin
        v_fee_input := v_text::numeric;
        if v_fee_input < 0 or v_fee_input > 0.05 then
          v_fee_ok := false;
          v_row_ok := false;
          v_errors := v_errors || jsonb_build_array(jsonb_build_object(
            'baris', v_baris, 'pesan', 'fee_pct harus 0 sampai 0,05.'
          ));
        end if;
      exception when others then
        v_fee_ok := false;
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'fee_pct harus berupa angka 0 sampai 0,05.'
        ));
      end;
    end if;

    if v_fee_ok then
      v_fee := coalesce(
        v_fee_input,
        case
          when v_tipe = 'beli' and v_sumber_beli = 'hmetd' then 0
          when v_tipe = 'beli' then coalesce(v_fee_beli, v_def_beli)
          else coalesce(v_fee_jual, v_def_jual)
        end
      );

      if v_fee is not null and (v_fee < 0 or v_fee > 0.05) then
        v_fee_ok := false;
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'fee_pct harus 0 sampai 0,05.'
        ));
      end if;
    end if;

    if v_row_ok and v_fee is null then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'fee_pct tidak dapat ditentukan.'
      ));
    end if;

    -- Alasan & catatan
    v_text := nullif(lower(btrim(coalesce(v_row->>'alasan_kategori', ''))), '');
    if v_text is not null then
      if v_text not in (
        'teknikal', 'fundamental', 'ambil_untung', 'cut_loss',
        'fomo', 'rebalancing', 'lainnya'
      ) then
        v_row_ok := false;
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'baris', v_baris, 'pesan', 'Kategori alasan tidak dikenal: ' || v_text
        ));
      else
        v_alasan := v_text;
      end if;
    end if;

    v_alasan_detail := nullif(btrim(coalesce(v_row->>'alasan_detail', '')), '');
    v_catatan := nullif(btrim(coalesce(v_row->>'catatan', '')), '');
    v_ext := nullif(btrim(coalesce(v_row->>'external_id', '')), '');
    v_crid := nullif(btrim(coalesce(v_row->>'client_request_id', '')), '');

    if length(coalesce(v_ext, '')) > 200 then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'external_id maksimal 200 karakter.'
      ));
    end if;

    if length(coalesce(v_crid, '')) > 200 then
      v_row_ok := false;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'baris', v_baris, 'pesan', 'client_request_id maksimal 200 karakter.'
      ));
    end if;

    if not v_row_ok then
      v_error_rows := v_error_rows + 1;
      continue;
    end if;

    -- Deteksi duplikat: external_id / client_request_id / exact match.
    v_duplikat := false;

    if v_ext is not null then
      if v_ext = any(v_seen_ext) or exists (
        select 1 from public.transaksi t
        where t.user_id = v_user and t.external_id = v_ext
      ) then
        v_duplikat := true;
      end if;
    end if;

    if not v_duplikat and v_crid is not null then
      if v_crid = any(v_seen_crid) or exists (
        select 1 from public.transaksi t
        where t.user_id = v_user and t.client_request_id = v_crid
      ) then
        v_duplikat := true;
      end if;
    end if;

    if not v_duplikat then
      if exists (
        select 1 from public.transaksi t
        where t.user_id = v_user
          and t.sekuritas_id = v_sek
          and t.tanggal = v_tanggal
          and t.kode_saham = v_kode
          and t.tipe = v_tipe
          and t.lembar = v_lembar
          and t.harga = v_harga
          and t.fee_pct = v_fee
          and coalesce(t.alasan_kategori, '') = coalesce(v_alasan, '')
          and coalesce(t.alasan_detail, '') = coalesce(v_alasan_detail, '')
          and coalesce(t.catatan, '') = coalesce(v_catatan, '')
      ) then
        v_duplikat := true;
      end if;
    end if;

    if not v_duplikat then
      v_row_key := concat_ws(
        '|', v_sek, v_tanggal, v_kode, v_tipe, v_lembar, v_harga, v_fee,
        coalesce(v_alasan, ''), coalesce(v_alasan_detail, ''), coalesce(v_catatan, '')
      );

      if v_row_key = any(v_seen_keys) then
        v_duplikat := true;
      else
        v_seen_keys := array_append(v_seen_keys, v_row_key);
      end if;
    end if;

    if v_duplikat then
      v_skip_count := v_skip_count + 1;
      continue;
    end if;

    if v_ext is not null then
      v_seen_ext := array_append(v_seen_ext, v_ext);
    end if;
    if v_crid is not null then
      v_seen_crid := array_append(v_seen_crid, v_crid);
    end if;

    v_valid_rows := v_valid_rows || jsonb_build_array(jsonb_build_object(
      'tanggal', v_tanggal,
      'sekuritas_id', v_sek,
      'kode_saham', v_kode,
      'tipe', v_tipe,
      'sumber_beli', v_sumber_beli,
      'lembar', v_lembar,
      'harga', v_harga,
      'fee_pct', v_fee,
      'alasan_kategori', v_alasan,
      'alasan_detail', v_alasan_detail,
      'catatan', v_catatan,
      'external_id', v_ext,
      'client_request_id', v_crid
    ));
  end loop;

  if v_error_rows > 0 then
    return jsonb_build_object(
      'ok', false, 'error_code', 'VALIDATION_ERROR',
      'message', 'Impor dibatalkan: perbaiki ' || v_error_rows || ' baris yang bermasalah.',
      'batch_id', null, 'total', v_total, 'sukses', 0, 'gagal', v_error_rows,
      'dilewati_duplikat', v_skip_count, 'errors', v_errors,
      'warnings', '[]'::jsonb, 'duplicate_batch', false
    );
  end if;

  if jsonb_array_length(v_valid_rows) = 0 then
    return jsonb_build_object(
      'ok', true, 'error_code', null,
      'message', 'Semua baris terdeteksi duplikat; tidak ada transaksi baru yang diimpor.',
      'batch_id', null, 'total', v_total, 'sukses', 0, 'gagal', 0,
      'dilewati_duplikat', v_skip_count, 'errors', '[]'::jsonb,
      'warnings', jsonb_build_array('SEMUA_DUPLIKAT'), 'duplicate_batch', false
    );
  end if;

  begin
    insert into public.import_batches (
      user_id, nama_file, sumber, idempotency_key,
      jumlah_baris, sukses, gagal, status
    ) values (
      v_user, null, v_sumber, v_key,
      v_total, 0, 0, 'importing'
    )
    returning id into v_batch_id;

    insert into public.transaksi (
      user_id, sekuritas_id, tanggal, kode_saham, tipe, sumber_beli,
      lembar, harga, fee_pct, alasan_kategori, alasan_detail, catatan,
      external_id, client_request_id, import_batch_id
    )
    select
      v_user,
      (r->>'sekuritas_id')::uuid,
      (r->>'tanggal')::date,
      r->>'kode_saham',
      r->>'tipe',
      r->>'sumber_beli',
      (r->>'lembar')::integer,
      (r->>'harga')::numeric,
      (r->>'fee_pct')::numeric,
      nullif(r->>'alasan_kategori', ''),
      nullif(r->>'alasan_detail', ''),
      nullif(r->>'catatan', ''),
      nullif(r->>'external_id', ''),
      nullif(r->>'client_request_id', ''),
      v_batch_id
    from jsonb_array_elements(v_valid_rows) with ordinality as x(r, ord)
    order by
      (r->>'tanggal')::date,
      case when r->>'tipe' = 'beli' then 0 else 1 end,
      ord;

    get diagnostics v_sukses = row_count;

    update public.import_batches b
    set sukses = v_sukses,
        gagal = 0,
        status = 'selesai'
    where b.id = v_batch_id and b.user_id = v_user;
  exception
    when others then
      v_msg := sqlerrm;
      v_code := 'VALIDATION_ERROR';

      if v_msg like 'OVERSELL:%' then
        v_code := 'OVERSELL';
        v_msg := replace(v_msg, 'OVERSELL: ', '');
      elsif v_msg like 'TRANSFER_INSUFFICIENT:%' then
        v_code := 'TRANSFER_INSUFFICIENT';
        v_msg := replace(v_msg, 'TRANSFER_INSUFFICIENT: ', '');
      elsif v_msg like 'VALIDATION_ERROR:%' then
        v_msg := replace(v_msg, 'VALIDATION_ERROR: ', '');
      end if;

      return jsonb_build_object(
        'ok', false, 'error_code', v_code,
        'message', 'Impor dibatalkan saat replay: ' || v_msg,
        'batch_id', null, 'total', v_total, 'sukses', 0,
        'gagal', jsonb_array_length(v_valid_rows),
        'dilewati_duplikat', v_skip_count,
        'errors', jsonb_build_array(jsonb_build_object(
          'baris', null, 'pesan', 'Replay gagal: ' || v_msg
        )),
        'warnings', '[]'::jsonb, 'duplicate_batch', false
      );
  end;

  return jsonb_build_object(
    'ok', true, 'error_code', null, 'message', null,
    'batch_id', v_batch_id,
    'total', v_total,
    'sukses', v_sukses,
    'gagal', 0,
    'dilewati_duplikat', v_skip_count,
    'errors', '[]'::jsonb,
    'warnings', case
      when v_skip_count > 0 then jsonb_build_array('DUPLIKAT_DILEWATI')
      else '[]'::jsonb
    end,
    'duplicate_batch', false
  );
end;
$$;

-- ============================================================
-- rpc_impor_batalkan
-- ============================================================

create or replace function public.rpc_impor_batalkan(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_batch record;
  v_hapus integer := 0;
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_batch_id is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Batch impor tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  select b.id, b.status, b.sukses
    into v_batch
  from public.import_batches b
  where b.id = p_batch_id and b.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Batch impor tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_batch.status = 'dibatalkan' then
    return jsonb_build_object(
      'ok', true, 'id', p_batch_id, 'error_code', null,
      'message', 'Batch sudah dibatalkan.', 'dihapus', 0,
      'warnings', jsonb_build_array('ALREADY_CANCELLED')
    );
  end if;

  if v_batch.status <> 'selesai' then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Hanya batch berstatus selesai yang dapat dibatalkan.',
      'warnings', '[]'::jsonb
    );
  end if;

  begin
    delete from public.transaksi t
    where t.user_id = v_user
      and t.import_batch_id = p_batch_id;

    get diagnostics v_hapus = row_count;

    update public.import_batches b
    set status = 'dibatalkan'
    where b.id = p_batch_id and b.user_id = v_user;
  exception
    when others then
      v_msg := sqlerrm;
      if v_msg like 'OVERSELL:%' then
        v_msg := replace(v_msg, 'OVERSELL: ', '');
      end if;
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message',
          'Batch tidak dapat dibatalkan karena ada transaksi lain yang bergantung. ' ||
          'Hapus transaksi terkait secara manual lalu coba lagi. Detail: ' || v_msg,
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', p_batch_id, 'error_code', null, 'message', null,
    'dihapus', v_hapus, 'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- Grant/revoke
-- ============================================================

revoke all on function public.rpc_impor_transaksi(jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.rpc_impor_batalkan(uuid)
  from public, anon, authenticated;

grant execute on function public.rpc_impor_transaksi(jsonb, text, text)
  to authenticated;
grant execute on function public.rpc_impor_batalkan(uuid)
  to authenticated;
