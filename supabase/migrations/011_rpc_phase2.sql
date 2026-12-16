-- ============================================================
-- 011_rpc_phase2.sql
-- Jurnal Saham IDX — Personal Edition
-- RPC aksi korporasi (split/reverse split) + cash compensation.
-- Spec v3.3 §5.7, §18.5, §18.6.
--
-- Catatan:
-- - Replay tetap dijalankan oleh trigger pada aksi_korporasi.
-- - rpc_input_kompensasi harus memicu replay sendiri karena
--   aksi_korporasi_kompensasi tidak memiliki trigger replay.
-- - Kas kompensasi dicatat di arus_dana tipe koreksi (idempoten).
-- ============================================================

-- ============================================================
-- rpc_validasi_split (invoker, preview)
-- ============================================================

create or replace function public.rpc_validasi_split(
  p_kode text,
  p_jenis text,
  p_rasio_lama integer,
  p_rasio_baru integer,
  p_tanggal date
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_jenis text := lower(btrim(coalesce(p_jenis, '')));
  v_valid boolean := true;
  v_warnings jsonb := '[]'::jsonb;
  v_rincian jsonb := '[]'::jsonb;
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_row record;
  v_total_lembar_before integer := 0;
  v_total_lembar_after integer := 0;
  v_total_modal_before numeric := 0;
  v_total_modal_after numeric := 0;
  v_pecahan numeric;
  v_modal_pecahan numeric;
begin
  if v_user is null then
    return jsonb_build_object(
      'valid', false,
      'lembar_sebelum', 0,
      'lembar_sesudah', 0,
      'harga_sebelum', null,
      'harga_sesudah', null,
      'total_modal_sebelum', 0,
      'total_modal_sesudah', 0,
      'peringatan', jsonb_build_array(jsonb_build_object(
        'kode', 'FORBIDDEN', 'level', 'hard',
        'pesan', 'Sesi tidak valid. Silakan login ulang.'
      )),
      'rincian', '[]'::jsonb
    );
  end if;

  if v_kode = '' then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'KODE_KOSONG', 'level', 'hard',
      'pesan', 'Kode saham wajib diisi.'
    ));
  elsif not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'KODE_TIDAK_DIKENAL', 'level', 'hard',
      'pesan', 'Kode saham tidak dikenal: ' || v_kode
    ));
  end if;

  if v_jenis not in ('split', 'reverse_split') then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'JENIS_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Jenis aksi harus split atau reverse_split.'
    ));
  elsif p_rasio_lama is null or p_rasio_baru is null
        or p_rasio_lama <= 0 or p_rasio_baru <= 0 then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'RASIO_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Rasio lama dan rasio baru harus lebih dari 0.'
    ));
  elsif v_jenis = 'split' and p_rasio_baru <= p_rasio_lama then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'RASIO_SPLIT', 'level', 'hard',
      'pesan', 'Split membutuhkan rasio baru lebih besar dari rasio lama.'
    ));
  elsif v_jenis = 'reverse_split' and p_rasio_baru >= p_rasio_lama then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'RASIO_REVERSE', 'level', 'hard',
      'pesan', 'Reverse split membutuhkan rasio baru lebih kecil dari rasio lama.'
    ));
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    v_valid := false;
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'TANGGAL_TIDAK_VALID', 'level', 'hard',
      'pesan', 'Tanggal efektif wajib diisi dan tidak boleh masa depan.'
    ));
  elsif p_tanggal < v_today then
    v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
      'kode', 'PRATINJAU_HISTORIS', 'level', 'info',
      'pesan', 'Pratinjau memakai lot saat ini; angka final mengikuti replay pada tanggal efektif.'
    ));
  end if;

  if v_valid then
    for v_row in
      select x.*
      from (
        with lot as (
          select
            l.id,
            l.sekuritas_id,
            s.nama,
            l.lembar_sisa,
            l.modal_sisa,
            l.tanggal_beli,
            l.sumber_prioritas,
            l.sumber_seq,
            round(
              l.lembar_sisa::numeric * p_rasio_baru / p_rasio_lama, 8
            ) as teoritis
          from public.posisi_lots l
          join public.sekuritas s
            on s.user_id = l.user_id and s.id = l.sekuritas_id
          where l.user_id = v_user
            and l.kode_saham = v_kode
            and l.lembar_sisa > 0
        ), dasar as (
          select
            lot.*,
            floor(teoritis)::integer as bulat,
            teoritis - floor(teoritis) as frac
          from lot
        ), total as (
          select
            sekuritas_id,
            sum(teoritis) as total_teoritis,
            sum(bulat)::integer as total_bulat
          from dasar
          group by sekuritas_id
        ), ranking as (
          select
            d.*,
            t.total_teoritis,
            t.total_bulat,
            row_number() over (
              partition by d.sekuritas_id
              order by d.frac desc, d.tanggal_beli, d.sumber_prioritas,
                       d.sumber_seq, d.id
            ) as rn
          from dasar d
          join total t on t.sekuritas_id = d.sekuritas_id
        ), final as (
          select
            r.*,
            r.bulat + case
              when r.rn <= (floor(r.total_teoritis)::integer - r.total_bulat)
              then 1 else 0
            end as sesudah
          from ranking r
        )
        select
          f.sekuritas_id,
          f.nama,
          sum(f.lembar_sisa)::integer as lembar_sebelum,
          sum(f.sesudah)::integer as lembar_sesudah,
          sum(f.modal_sisa)::numeric as modal_sebelum,
          sum(f.teoritis)::numeric as total_teoritis
        from final f
        group by f.sekuritas_id, f.nama
      ) x
      order by x.nama
    loop
      v_pecahan := round(v_row.total_teoritis - v_row.lembar_sesudah, 8);
      v_modal_pecahan := case
        when v_row.total_teoritis > 0
        then round(v_row.modal_sebelum * v_pecahan / v_row.total_teoritis, 2)
        else 0
      end;
      if v_modal_pecahan > v_row.modal_sebelum then
        v_modal_pecahan := v_row.modal_sebelum;
      end if;

      v_total_lembar_before := v_total_lembar_before + v_row.lembar_sebelum;
      v_total_lembar_after := v_total_lembar_after + v_row.lembar_sesudah;
      v_total_modal_before := v_total_modal_before + v_row.modal_sebelum;
      v_total_modal_after := v_total_modal_after
        + (v_row.modal_sebelum - v_modal_pecahan);

      v_rincian := v_rincian || jsonb_build_array(jsonb_build_object(
        'sekuritas_id', v_row.sekuritas_id,
        'nama', v_row.nama,
        'lembar_sebelum', v_row.lembar_sebelum,
        'lembar_sesudah', v_row.lembar_sesudah,
        'pecahan', v_pecahan,
        'modal_sebelum', v_row.modal_sebelum,
        'modal_sesudah', v_row.modal_sebelum - v_modal_pecahan
      ));

      if v_pecahan > 0 then
        v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
          'kode', 'PECAHAN', 'level', 'info',
          'pesan', 'Broker ' || v_row.nama || ' memiliki '
            || trim(trailing '.' from trim(trailing '0' from v_pecahan::text))
            || ' lembar pecahan. Isi harga kompensasi setelah split.'
        ));
      end if;
    end loop;

    if v_total_lembar_before = 0 then
      v_warnings := v_warnings || jsonb_build_array(jsonb_build_object(
        'kode', 'TIDAK_ADA_POSISI', 'level', 'info',
        'pesan', 'Tidak ada lot terbuka. Split tetap dapat disimpan dan akan diterapkan saat replay.'
      ));
    end if;
  end if;

  return jsonb_build_object(
    'valid', v_valid,
    'lembar_sebelum', v_total_lembar_before,
    'lembar_sesudah', v_total_lembar_after,
    'harga_sebelum', case
      when v_total_lembar_before > 0
      then round(v_total_modal_before / v_total_lembar_before, 4)
      else null
    end,
    'harga_sesudah', case
      when v_total_lembar_after > 0
      then round(v_total_modal_after / v_total_lembar_after, 4)
      else null
    end,
    'total_modal_sebelum', v_total_modal_before,
    'total_modal_sesudah', v_total_modal_after,
    'peringatan', v_warnings,
    'rincian', v_rincian
  );
end;
$$;

-- ============================================================
-- rpc_aksi_korporasi_simpan
-- ============================================================

create or replace function public.rpc_aksi_korporasi_simpan(
  p_id uuid default null,
  p_kode text default null,
  p_jenis text default null,
  p_tanggal date default null,
  p_rasio_lama integer default null,
  p_rasio_baru integer default null,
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
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_jenis text := lower(btrim(coalesce(p_jenis, '')));
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_kode = '' then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Kode saham wajib diisi.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (select 1 from public.saham sh where sh.kode = v_kode) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Kode saham tidak dikenal: ' || v_kode, 'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal efektif wajib diisi dan tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_jenis not in ('split', 'reverse_split') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Jenis aksi harus split atau reverse_split.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_rasio_lama is null or p_rasio_baru is null
     or p_rasio_lama <= 0 or p_rasio_baru <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Rasio lama dan rasio baru harus lebih dari 0.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_jenis = 'split' and p_rasio_baru <= p_rasio_lama then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Split membutuhkan rasio baru lebih besar dari rasio lama.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_jenis = 'reverse_split' and p_rasio_baru >= p_rasio_lama then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Reverse split membutuhkan rasio baru lebih kecil dari rasio lama.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_id is null and p_client_request_id is not null then
    select k.id into v_id
    from public.aksi_korporasi k
    where k.user_id = v_user
      and k.client_request_id = p_client_request_id;

    if found then
      return jsonb_build_object(
        'ok', true, 'id', v_id, 'error_code', null, 'message', null,
        'warnings', jsonb_build_array('DUPLICATE_REQUEST')
      );
    end if;
  end if;

  if p_id is not null and not exists (
    select 1 from public.aksi_korporasi k
    where k.id = p_id and k.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Aksi korporasi tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    if p_id is null then
      insert into public.aksi_korporasi (
        user_id, kode_saham, jenis, tanggal_efektif,
        rasio_lama, rasio_baru, catatan, client_request_id
      ) values (
        v_user, v_kode, v_jenis, p_tanggal,
        p_rasio_lama, p_rasio_baru, p_catatan, p_client_request_id
      )
      returning id into v_id;
    else
      update public.aksi_korporasi k
      set kode_saham = v_kode,
          jenis = v_jenis,
          tanggal_efektif = p_tanggal,
          rasio_lama = p_rasio_lama,
          rasio_baru = p_rasio_baru,
          catatan = p_catatan,
          client_request_id = coalesce(p_client_request_id, k.client_request_id)
      where k.id = p_id and k.user_id = v_user;

      if not found then
        return jsonb_build_object(
          'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
          'message', 'Aksi korporasi tidak ditemukan.', 'warnings', '[]'::jsonb
        );
      end if;

      v_id := p_id;
    end if;
  exception
    when unique_violation then
      if p_client_request_id is not null then
        select k.id into v_id
        from public.aksi_korporasi k
        where k.user_id = v_user
          and k.client_request_id = p_client_request_id;

        if found then
          return jsonb_build_object(
            'ok', true, 'id', v_id, 'error_code', null, 'message', null,
            'warnings', jsonb_build_array('DUPLICATE_REQUEST')
          );
        end if;
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message', 'Aksi korporasi bentrok dengan data yang sudah ada.',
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

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Aksi korporasi ditolak. Periksa rasio, tanggal, dan posisi terbuka.',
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
-- rpc_aksi_korporasi_hapus
-- ============================================================

create or replace function public.rpc_aksi_korporasi_hapus(p_id uuid)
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
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'warnings', '[]'::jsonb
    );
  end if;

  if not exists (
    select 1 from public.aksi_korporasi k
    where k.id = p_id and k.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Aksi korporasi tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    -- Kas kompensasi bukan hasil replay; hapus eksplisit agar tidak yatim.
    delete from public.arus_dana a
    where a.user_id = v_user
      and a.referensi_id = p_id
      and a.metadata->>'jenis' = 'cash_compensation';

    delete from public.aksi_korporasi k
    where k.id = p_id and k.user_id = v_user;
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
        'message', 'Aksi korporasi tidak dapat dihapus.',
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
-- rpc_input_kompensasi
-- ============================================================

create or replace function public.rpc_input_kompensasi(
  p_aksi_id uuid,
  p_sekuritas_id uuid,
  p_harga numeric,
  p_tanggal date,
  p_bukti text default null,
  p_client_request_id text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_komp_id uuid;
  v_kode text;
  v_tanggal_efektif date;
  v_nilai numeric;
  v_arus_id uuid;
  v_client text;
  v_warnings jsonb := '[]'::jsonb;
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'warnings', '[]'::jsonb
    );
  end if;

  select k.kode_saham, k.tanggal_efektif
    into v_kode, v_tanggal_efektif
  from public.aksi_korporasi k
  where k.id = p_aksi_id and k.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Aksi korporasi tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if not exists (
    select 1 from public.sekuritas s
    where s.id = p_sekuritas_id and s.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_harga is null or p_harga <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Harga kompensasi harus lebih dari 0.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal is null or p_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal kompensasi wajib diisi dan tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal < v_tanggal_efektif then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal kompensasi tidak boleh sebelum tanggal efektif.',
      'warnings', '[]'::jsonb
    );
  end if;

  if not exists (
    select 1
    from public.aksi_korporasi_lot_allocations a
    where a.user_id = v_user
      and a.aksi_korporasi_id = p_aksi_id
      and a.sekuritas_id = p_sekuritas_id
      and a.kuantitas_pecahan > 0
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tidak ada pecahan pada broker ini untuk aksi korporasi tersebut.',
      'warnings', '[]'::jsonb
    );
  end if;

  if (
    select coalesce(sum(round(a.kuantitas_pecahan * p_harga, 2)), 0)
    from public.aksi_korporasi_lot_allocations a
    where a.user_id = v_user
      and a.aksi_korporasi_id = p_aksi_id
      and a.sekuritas_id = p_sekuritas_id
      and a.kuantitas_pecahan > 0
  ) <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Nilai kompensasi membulatkan ke nol. Periksa harga kompensasi.',
      'warnings', '[]'::jsonb
    );
  end if;

  begin
    select k.id into v_komp_id
    from public.aksi_korporasi_kompensasi k
    where k.user_id = v_user
      and k.aksi_korporasi_id = p_aksi_id
      and k.sekuritas_id = p_sekuritas_id;

    if found then
      update public.aksi_korporasi_kompensasi k
      set harga = p_harga,
          tanggal = p_tanggal,
          bukti = coalesce(p_bukti, k.bukti)
      where k.id = v_komp_id;
    else
      insert into public.aksi_korporasi_kompensasi (
        user_id, aksi_korporasi_id, sekuritas_id, harga, tanggal, bukti
      ) values (
        v_user, p_aksi_id, p_sekuritas_id, p_harga, p_tanggal, p_bukti
      )
      returning id into v_komp_id;
    end if;

    -- Replay membentuk realized_korporasi dari harga yang baru diinput.
    perform public.fn_recompute_user(v_user);

    select coalesce(sum(r.nilai_kompensasi), 0)
      into v_nilai
    from public.realized_korporasi r
    where r.user_id = v_user
      and r.aksi_korporasi_id = p_aksi_id
      and r.sekuritas_id = p_sekuritas_id;

    if v_nilai <= 0 then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Realized kompensasi belum terbentuk. Periksa data split.',
        'warnings', '[]'::jsonb
      );
    end if;

    v_client := 'cashcomp:' || p_aksi_id::text || ':' || p_sekuritas_id::text;

    select a.id into v_arus_id
    from public.arus_dana a
    where a.user_id = v_user
      and a.client_request_id = v_client;

    if found then
      update public.arus_dana a
      set tanggal = p_tanggal,
          jumlah = v_nilai,
          kode_saham = v_kode,
          catatan = 'Kompensasi pecahan ' || v_kode,
          metadata = jsonb_build_object(
            'jenis', 'cash_compensation',
            'aksi_korporasi_id', p_aksi_id,
            'sekuritas_id', p_sekuritas_id,
            'harga_kompensasi', p_harga
          )
      where a.id = v_arus_id;
    else
      insert into public.arus_dana (
        user_id, sekuritas_id, tanggal, tipe, arah, jumlah,
        catatan, sumber, referensi_id, kode_saham, metadata, client_request_id
      ) values (
        v_user, p_sekuritas_id, p_tanggal, 'koreksi', 'masuk', v_nilai,
        'Kompensasi pecahan ' || v_kode, 'sistem', p_aksi_id, v_kode,
        jsonb_build_object(
          'jenis', 'cash_compensation',
          'aksi_korporasi_id', p_aksi_id,
          'sekuritas_id', p_sekuritas_id,
          'harga_kompensasi', p_harga
        ),
        v_client
      );
    end if;

    if exists (
      select 1
      from public.aksi_korporasi_lot_allocations a
      where a.user_id = v_user
        and a.aksi_korporasi_id = p_aksi_id
        and a.sekuritas_id = p_sekuritas_id
        and a.status = 'perlu_konfirmasi'
    ) then
      v_warnings := v_warnings || jsonb_build_array(
        'PERLU_KONFIRMASI: sebagian alokasi pecahan perlu diperiksa manual.'
      );
    end if;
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
        'message', 'Kompensasi ditolak. Periksa harga, tanggal, dan posisi pecahan.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', v_komp_id, 'error_code', null, 'message', null,
    'warnings', v_warnings
  );
end;
$$;

-- ============================================================
-- Grant/revoke
-- ============================================================

revoke all on function public.rpc_validasi_split(text, text, integer, integer, date)
  from public, anon, authenticated;
revoke all on function public.rpc_aksi_korporasi_simpan(
  uuid, text, text, date, integer, integer, text, text
) from public, anon, authenticated;
revoke all on function public.rpc_aksi_korporasi_hapus(uuid)
  from public, anon, authenticated;
revoke all on function public.rpc_input_kompensasi(
  uuid, uuid, numeric, date, text, text
) from public, anon, authenticated;

grant execute on function public.rpc_validasi_split(text, text, integer, integer, date)
  to authenticated;
grant execute on function public.rpc_aksi_korporasi_simpan(
  uuid, text, text, date, integer, integer, text, text
) to authenticated;
grant execute on function public.rpc_aksi_korporasi_hapus(uuid)
  to authenticated;
grant execute on function public.rpc_input_kompensasi(
  uuid, uuid, numeric, date, text, text
) to authenticated;
