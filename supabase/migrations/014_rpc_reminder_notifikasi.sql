-- ============================================================
-- 014_rpc_reminder_notifikasi.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §9.4 Reminder Cerdas, §9.5 Notifikasi, §9.6 Watchlist,
-- §17.5 Kalender bursa.
--
-- Isi:
-- - rpc_transaksi_simpan: tambah p_is_aturan untuk menandai transaksi
--   sebagai aturan/pelajaran (trigger #3 memakai is_aturan + catatan).
-- - rpc_pelajaran_saat_jual: catatan/aturan lama relevan, maks 3 terbaru.
-- - fn_reminder(p_user): mesin 7 trigger, maks 3/hari, dedupe + dismiss-aware.
--   Dipanggil cron langsung (tanpa auth.uid) atau oleh rpc_reminder_cerdas.
-- - rpc_reminder_cerdas(): panggil fn_reminder(auth.uid()).
-- - Grant notifikasi diperketat: update hanya kolom dibaca.
--
-- Tidak membuat ulang tabel watchlist/notifikasi/reminder_dismissed;
-- semuanya sudah ada di 003_schema_support.sql + 009_rls_grants.sql.
-- ============================================================

-- ============================================================
-- rpc_transaksi_simpan (tambah p_is_aturan)
-- ============================================================

drop function if exists public.rpc_transaksi_simpan(
  uuid, date, text, text, uuid, integer, numeric, numeric,
  text, text, text, text, uuid, text
);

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
  p_client_request_id text default null,
  p_is_aturan boolean default null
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
  v_is_aturan boolean;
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

  -- p_is_aturan null saat update mempertahankan nilai lama agar pemanggil
  -- lama tetap kompatibel; insert null berarti false.
  v_is_aturan := case
    when p_id is not null and p_is_aturan is null then coalesce((
      select t.is_aturan from public.transaksi t
      where t.id = p_id and t.user_id = v_user
    ), false)
    else coalesce(p_is_aturan, false)
  end;

  if v_is_aturan
     and length(btrim(coalesce(p_catatan, ''))) < 3 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Catatan minimal 3 karakter untuk menandai transaksi sebagai aturan/pelajaran.',
      'warnings', '[]'::jsonb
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
        alasan_detail, catatan, is_aturan, client_request_id
      ) values (
        v_user, p_sekuritas_id, p_rencana_id, p_tanggal, v_kode, v_tipe,
        v_sumber, p_lembar, p_harga, v_fee, p_alasan_kategori,
        p_alasan_detail, p_catatan, v_is_aturan,
        p_client_request_id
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
          is_aturan = v_is_aturan,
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
        'message', 'Transaksi ditolak: ' || v_msg,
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
-- rpc_pelajaran_saat_jual
-- Spec v3.3 §6.2, Prompt 8. Invoker + RLS.
-- Sumber: transaksi.is_aturan + catatan, dan aturan/evaluasi rencana.
-- Maks 3 terbaru untuk kode (dan broker bila diberikan).
-- ============================================================

create or replace function public.rpc_pelajaran_saat_jual(
  p_kode text default null,
  p_sekuritas_id uuid default null
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_pelajaran jsonb;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'kode', v_kode, 'pelajaran', '[]'::jsonb
    );
  end if;

  if v_kode = '' then
    return jsonb_build_object(
      'ok', true, 'kode', null, 'pelajaran', '[]'::jsonb
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'tanggal', x.tanggal,
    'catatan', x.catatan,
    'sumber', x.sumber,
    'referensi_id', x.referensi_id
  ) order by x.tanggal desc, x.referensi_id desc), '[]'::jsonb)
  into v_pelajaran
  from (
    select y.tanggal, y.catatan, y.sumber, y.referensi_id
    from (
      select
        t.tanggal,
        btrim(t.catatan) as catatan,
        'transaksi'::text as sumber,
        t.id as referensi_id
      from public.transaksi t
      where t.user_id = v_user
        and t.kode_saham = v_kode
        and (p_sekuritas_id is null or t.sekuritas_id = p_sekuritas_id)
        and t.is_aturan
        and length(btrim(coalesce(t.catatan, ''))) > 0

      union all

      select
        (r.updated_at at time zone 'Asia/Jakarta')::date as tanggal,
        coalesce(
          nullif(btrim(r.evaluasi_jsonb->>'aturan'), ''),
          btrim(r.evaluasi_akhir)
        ) as catatan,
        'rencana'::text as sumber,
        r.id as referensi_id
      from public.rencana_trading r
      where r.user_id = v_user
        and r.kode_saham = v_kode
        and (p_sekuritas_id is null or r.sekuritas_id = p_sekuritas_id)
        and (
          length(btrim(coalesce(r.evaluasi_jsonb->>'aturan', ''))) > 0
          or (r.evaluasi_akhir is not null and length(btrim(r.evaluasi_akhir)) > 0)
        )
    ) y
    order by y.tanggal desc, y.referensi_id desc
    limit 3
  ) x;

  return jsonb_build_object(
    'ok', true, 'kode', v_kode, 'pelajaran', v_pelajaran
  );
end;
$$;

-- ============================================================
-- fn_reminder(p_user)
-- Spec v3.3 §9.4, §17.5. Internal: dipanggil cron/service langsung,
-- tidak diberi execute ke authenticated/anon.
--
-- 7 trigger:
-- 1. mendekat_target   : rencana beli aktif, harga >= 0.9 * target_jual
-- 2. mendekat_stop     : rencana beli aktif, harga <= 1.05 * stop_loss
--                         (<= stop_loss = menembus, selebihnya = mendekat)
-- 3. pelajaran_lama    : transaksi.is_aturan + catatan / aturan rencana
--                         berumur >= 30 hari untuk saham yang sedang relevan
-- 4. tidak_mencatat    : >= 5 hari bursa tanpa transaksi/rencana baru
-- 5. rencana_kedaluwarsa: rencana aktif > 30 hari tanpa transaksi terkait
-- 6. dividen_ex        : ex-date besok untuk saham yang dipegang
-- 7. streak            : >= 10 transaksi berurutan sesuai rencana
--
-- Maks 3 notifikasi reminder per hari (Asia/Jakarta), urut prioritas:
-- menembus stop > mendekat stop > dividen ex-date > mendekat target >
-- rencana kedaluwarsa > pelajaran lama > tidak mencatat > streak.
-- Dedupe: unique(user_id, dedupe_key); key menyertakan tanggal.
-- Dismiss: reminder_dismissed (user_id, jenis, kode_saham, tanggal).
-- ============================================================

create or replace function public.fn_reminder(p_user uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_kalender_resmi boolean;
  v_cal_estimated boolean;
  v_existing_today integer := 0;
  v_sisa integer := 0;
  v_id uuid;
  v_hasil jsonb := '[]'::jsonb;
  v_last_activity date;
  v_hari_tanpa_catat integer := 0;
  v_streak integer := 0;
  v_streak_trx_id uuid;
  v_trx record;
  v_kand record;
begin
  if p_user is null then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'tanggal', null,
      'calendar_estimated', false,
      'maks_harian', 3,
      'reminders', '[]'::jsonb
    );
  end if;

  -- Flag kalender: true bila hari ini belum terverifikasi resmi atau
  -- masih ada baris fallback/belum terverifikasi pada 90 hari terakhir.
  select exists (
    select 1
    from public.hari_bursa hb
    where hb.tanggal = v_today
      and hb.verified_at is not null
      and coalesce(hb.sumber, '') <> 'fallback_weekday'
  ) and not exists (
    select 1
    from public.hari_bursa hb
    where hb.tanggal between (v_today - 90) and v_today
      and (hb.verified_at is null or coalesce(hb.sumber, '') = 'fallback_weekday')
  ) into v_kalender_resmi;
  v_cal_estimated := not coalesce(v_kalender_resmi, false);

  -- Hitung notifikasi reminder yang sudah dibuat hari ini (termasuk yang
  -- sudah di-dismiss; batas 3/hari tetap berlaku).
  select count(*)::int into v_existing_today
  from public.notifikasi n
  where n.user_id = p_user
    and n.tipe in (
      'mendekat_target', 'mendekat_stop', 'pelajaran_lama',
      'tidak_mencatat', 'rencana_kedaluwarsa', 'dividen_ex', 'streak'
    )
    and (n.created_at at time zone 'Asia/Jakarta')::date = v_today;
  v_sisa := greatest(0, 3 - v_existing_today);

  -- Trigger #4: aktivitas terakhir mencatat (tanggal transaksi/rencana
  -- atau waktu pencatatannya, supaya input backdate tetap dihitung aktif).
  select max(d) into v_last_activity
  from (
    select greatest(
      (t.created_at at time zone 'Asia/Jakarta')::date,
      t.tanggal
    ) as d
    from public.transaksi t
    where t.user_id = p_user

    union all

    select greatest(
      (r.created_at at time zone 'Asia/Jakarta')::date,
      r.tanggal_buat
    ) as d
    from public.rencana_trading r
    where r.user_id = p_user
  ) z;

  if v_last_activity is not null and v_last_activity < v_today then
    select count(*)::int into v_hari_tanpa_catat
    from generate_series(v_last_activity + 1, v_today, interval '1 day') d
    where coalesce(
      (
        select hb.is_trading_day
        from public.hari_bursa hb
        where hb.tanggal = d::date
      ),
      extract(isodow from d::date) < 6
    );
  else
    v_hari_tanpa_catat := 0;
  end if;

  -- Trigger #7: streak transaksi berurutan sesuai rencana (dari terbaru).
  for v_trx in
    select
      t.id,
      t.rencana_id,
      t.tipe,
      t.harga,
      r.id as rencana_ada,
      r.arah,
      r.stop_loss,
      r.target_jual
    from public.transaksi t
    left join public.rencana_trading r
      on r.id = t.rencana_id and r.user_id = p_user
    where t.user_id = p_user
    order by t.tanggal desc, t.seq desc
  loop
    if v_trx.rencana_id is not null
       and v_trx.rencana_ada is not null
       and v_trx.tipe = v_trx.arah
       and (v_trx.stop_loss is null or v_trx.harga >= v_trx.stop_loss)
       and (v_trx.target_jual is null or v_trx.harga <= v_trx.target_jual)
    then
      v_streak := v_streak + 1;
      if v_streak = 1 then
        v_streak_trx_id := v_trx.id;
      end if;
    else
      exit;
    end if;
  end loop;

  -- Kandidat reminder hari ini, diurutkan prioritas.
  for v_kand in
    with kandidat as (
      -- #1 Mendekat target (rencana beli aktif)
      select
        4 as prioritas,
        'mendekat_target'::text as jenis,
        r.kode_saham,
        'Mendekat target'::text as judul,
        r.kode_saham || ' '
          || trim_scale(round(h.close_price, 2))::text
          || ' → targetmu '
          || trim_scale(round(r.target_jual, 2))::text
          || '.' as isi,
        r.id as referensi_id,
        r.kode_saham as referensi_kode,
        'reminder:mendekat_target:' || v_today::text || ':' || r.kode_saham as dedupe_key
      from public.rencana_trading r
      join lateral public.fn_harga_efektif(p_user, r.kode_saham, v_today) h on true
      where r.user_id = p_user
        and r.arah = 'beli'
        and r.status in ('aktif', 'sebagian')
        and r.target_jual is not null
        and h.close_price >= 0.9 * r.target_jual

      union all

      -- #2 Mendekat / menembus stop (rencana beli aktif)
      select
        case when h.close_price <= r.stop_loss then 1 else 2 end,
        'mendekat_stop'::text,
        r.kode_saham,
        case
          when h.close_price <= r.stop_loss then 'Menembus stop'
          else 'Mendekat stop'
        end::text,
        r.kode_saham || ' '
          || trim_scale(round(h.close_price, 2))::text
          || case
               when h.close_price <= r.stop_loss then ' menembus stop '
               else ' mendekat stop '
             end
          || trim_scale(round(r.stop_loss, 2))::text
          || '.' as isi,
        r.id,
        r.kode_saham,
        'reminder:mendekat_stop:' || v_today::text || ':' || r.kode_saham
      from public.rencana_trading r
      join lateral public.fn_harga_efektif(p_user, r.kode_saham, v_today) h on true
      where r.user_id = p_user
        and r.arah = 'beli'
        and r.status in ('aktif', 'sebagian')
        and r.stop_loss is not null
        and h.close_price <= 1.05 * r.stop_loss

      union all

      -- #3 Pelajaran lama: aturan transaksi (is_aturan + catatan) atau
      -- aturan rencana, umur >= 30 hari, untuk saham yang sedang relevan.
      select
        6,
        'pelajaran_lama'::text,
        x.kode_saham,
        'Pelajaran lama'::text,
        case
          when x.hari >= 30 then (x.hari / 30)::text || ' bln lalu'
          else x.hari::text || ' hari lalu'
        end
          || ' kamu tulis: "' || x.catatan || '".' as isi,
        x.referensi_id,
        x.kode_saham,
        'reminder:pelajaran_lama:' || v_today::text || ':' || x.kode_saham
      from (
        select distinct on (a.kode_saham)
          a.kode_saham,
          a.referensi_id,
          a.catatan,
          a.hari
        from (
          select
            t.kode_saham,
            t.id as referensi_id,
            btrim(t.catatan) as catatan,
            (v_today - t.tanggal) as hari
          from public.transaksi t
          where t.user_id = p_user
            and t.is_aturan
            and length(btrim(coalesce(t.catatan, ''))) >= 3
            and t.tanggal <= (v_today - 30)
            and (
              exists (
                select 1 from public.posisi_saham ps
                where ps.user_id = p_user
                  and ps.kode_saham = t.kode_saham
                  and ps.lembar > 0
              )
              or exists (
                select 1 from public.rencana_trading r2
                where r2.user_id = p_user
                  and r2.kode_saham = t.kode_saham
                  and r2.status in ('aktif', 'sebagian')
              )
              or exists (
                select 1 from public.watchlist w
                where w.user_id = p_user and w.kode_saham = t.kode_saham
              )
            )

          union all

          select
            r3.kode_saham,
            r3.id as referensi_id,
            btrim(r3.evaluasi_jsonb->>'aturan') as catatan,
            (v_today - (r3.updated_at at time zone 'Asia/Jakarta')::date) as hari
          from public.rencana_trading r3
          where r3.user_id = p_user
            and length(btrim(coalesce(r3.evaluasi_jsonb->>'aturan', ''))) >= 3
            and (r3.updated_at at time zone 'Asia/Jakarta')::date <= (v_today - 30)
            and (
              exists (
                select 1 from public.posisi_saham ps
                where ps.user_id = p_user
                  and ps.kode_saham = r3.kode_saham
                  and ps.lembar > 0
              )
              or exists (
                select 1 from public.rencana_trading r2
                where r2.user_id = p_user
                  and r2.kode_saham = r3.kode_saham
                  and r2.status in ('aktif', 'sebagian')
              )
              or exists (
                select 1 from public.watchlist w
                where w.user_id = p_user and w.kode_saham = r3.kode_saham
              )
            )
        ) a
        order by a.kode_saham, a.hari asc, a.referensi_id asc
      ) x

      union all

      -- #4 Tidak mencatat (>= 5 hari bursa)
      select
        7,
        'tidak_mencatat'::text,
        null::text,
        'Tidak mencatat'::text,
        v_hari_tanpa_catat::text || ' hari tak mencatat.',
        null::uuid,
        null::text,
        'reminder:tidak_mencatat:' || v_today::text
      from (select 1) z
      where v_hari_tanpa_catat >= 5

      union all

      -- #5 Rencana aktif > 30 hari tanpa aksi
      select
        5,
        'rencana_kedaluwarsa'::text,
        r.kode_saham,
        'Rencana tanpa aksi'::text,
        'Rencana ' || r.kode_saham || ' '
          || (v_today - r.tanggal_buat)::text
          || ' hari tanpa aksi.',
        r.id,
        r.kode_saham,
        'reminder:rencana_kedaluwarsa:' || v_today::text || ':' || r.kode_saham
      from public.rencana_trading r
      where r.user_id = p_user
        and r.status in ('aktif', 'sebagian')
        and r.tanggal_buat < (v_today - 30)
        and not exists (
          select 1 from public.transaksi t
          where t.user_id = p_user and t.rencana_id = r.id
        )

      union all

      -- #6 Dividen: ex-date besok untuk saham yang dipegang
      select
        3,
        'dividen_ex'::text,
        d.kode_saham,
        'Dividen ex-date'::text,
        d.kode_saham || ' ex-date besok.',
        null::uuid,
        d.kode_saham,
        'reminder:dividen_ex:' || v_today::text || ':' || d.kode_saham
      from public.dividen d
      where d.user_id = p_user
        and d.tanggal_ex = (v_today + 1)
        and exists (
          select 1 from public.posisi_saham ps
          where ps.user_id = p_user
            and ps.kode_saham = d.kode_saham
            and ps.lembar > 0
        )

      union all

      -- #7 Streak >= 10 transaksi berurutan sesuai rencana
      select
        8,
        'streak'::text,
        null::text,
        'Streak'::text,
        '🔥 ' || v_streak::text || ' transaksi sesuai rencana.',
        v_streak_trx_id,
        null::text,
        'reminder:streak:' || v_today::text
      from (select 1) z
      where v_streak >= 10
    )
    select k.*
    from kandidat k
    order by k.prioritas asc, k.kode_saham asc nulls last, k.referensi_id asc
  loop
    exit when v_sisa <= 0;

    if exists (
      select 1 from public.reminder_dismissed rd
      where rd.user_id = p_user
        and rd.jenis = v_kand.jenis
        and rd.kode_saham is not distinct from v_kand.referensi_kode
        and rd.tanggal = v_today
    ) then
      continue;
    end if;

    v_id := null;
    insert into public.notifikasi (
      user_id, tipe, judul, isi, referensi_id, referensi_kode,
      dibaca, dedupe_key
    ) values (
      p_user, v_kand.jenis, v_kand.judul, v_kand.isi, v_kand.referensi_id,
      v_kand.referensi_kode, false, v_kand.dedupe_key
    )
    on conflict (user_id, dedupe_key) do nothing
    returning id into v_id;

    if v_id is not null then
      v_sisa := v_sisa - 1;
    end if;
  end loop;

  -- Kembalikan reminder hari ini yang belum di-dismiss, urut prioritas.
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', x.id,
    'jenis', x.tipe,
    'prioritas', x.prioritas,
    'judul', x.judul,
    'isi', x.isi,
    'referensi_id', x.referensi_id,
    'referensi_kode', x.referensi_kode,
    'kode_saham', x.referensi_kode,
    'dibaca', x.dibaca,
    'created_at', x.created_at,
    'tanggal', v_today,
    'dedupe_key', x.dedupe_key
  ) order by x.prioritas asc, x.created_at asc, x.id asc), '[]'::jsonb)
  into v_hasil
  from (
    select
      n.*,
      case n.tipe
        when 'mendekat_stop' then
          case when n.isi like '%menembus stop%' then 1 else 2 end
        when 'dividen_ex' then 3
        when 'mendekat_target' then 4
        when 'rencana_kedaluwarsa' then 5
        when 'pelajaran_lama' then 6
        when 'tidak_mencatat' then 7
        when 'streak' then 8
        else 99
      end as prioritas
    from public.notifikasi n
    where n.user_id = p_user
      and n.tipe in (
        'mendekat_target', 'mendekat_stop', 'pelajaran_lama',
        'tidak_mencatat', 'rencana_kedaluwarsa', 'dividen_ex', 'streak'
      )
      and (n.created_at at time zone 'Asia/Jakarta')::date = v_today
      and not exists (
        select 1 from public.reminder_dismissed rd
        where rd.user_id = p_user
          and rd.jenis = n.tipe
          and rd.kode_saham is not distinct from n.referensi_kode
          and rd.tanggal = v_today
      )
  ) x;

  return jsonb_build_object(
    'ok', true,
    'tanggal', v_today,
    'calendar_estimated', v_cal_estimated,
    'maks_harian', 3,
    'reminders', v_hasil
  );
end;
$$;

-- ============================================================
-- rpc_reminder_cerdas
-- Hanya memanggil fn_reminder dengan auth.uid().
-- ============================================================

create or replace function public.rpc_reminder_cerdas()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false,
      'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'tanggal', null,
      'calendar_estimated', false,
      'maks_harian', 3,
      'reminders', '[]'::jsonb
    );
  end if;

  return public.fn_reminder(v_user);
end;
$$;

-- ============================================================
-- Notifikasi: client hanya boleh UPDATE kolom dibaca.
-- ============================================================

revoke update on table public.notifikasi from authenticated;
grant update (dibaca) on table public.notifikasi to authenticated;

-- ============================================================
-- Grants RPC
-- ============================================================

revoke all on function public.rpc_transaksi_simpan(
  uuid, date, text, text, uuid, integer, numeric, numeric,
  text, text, text, text, uuid, text, boolean
) from public, anon, authenticated;
grant execute on function public.rpc_transaksi_simpan(
  uuid, date, text, text, uuid, integer, numeric, numeric,
  text, text, text, text, uuid, text, boolean
) to authenticated;

revoke all on function public.rpc_pelajaran_saat_jual(text, uuid)
  from public, anon, authenticated;
grant execute on function public.rpc_pelajaran_saat_jual(text, uuid)
  to authenticated;

revoke all on function public.rpc_reminder_cerdas()
  from public, anon, authenticated;
grant execute on function public.rpc_reminder_cerdas()
  to authenticated;

-- Internal: hanya owner/cron (bukan authenticated/anon).
revoke all on function public.fn_reminder(uuid)
  from public, anon, authenticated;
