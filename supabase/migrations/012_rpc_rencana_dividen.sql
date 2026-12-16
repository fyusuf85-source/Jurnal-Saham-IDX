-- ============================================================
-- 012_rpc_rencana_dividen.sql
-- Jurnal Saham IDX — Personal Edition
-- RPC rencana trading, evaluasi rencana, dividen, skor disiplin.
-- Spec v3.3 §5.8, §5.11, §7.10.
--
-- Catatan:
-- - rencana_trading/dividen hanya bisa ditulis lewat RPC definer.
-- - Trigger replay pada dividen menangani lot dividen saham.
-- - Dividen tunai masuk v_cash_ledger langsung dari tabel dividen.
-- - Semua tanggal memakai zona Asia/Jakarta.
-- ============================================================

-- ============================================================
-- rpc_rencana_simpan
-- ============================================================

create or replace function public.rpc_rencana_simpan(
  p_id uuid default null,
  p_sekuritas_id uuid default null,
  p_kode text default null,
  p_arah text default 'beli',
  p_alasan text default null,
  p_harga_rencana numeric default null,
  p_target_jual numeric default null,
  p_stop_loss numeric default null,
  p_lembar_rencana integer default null,
  p_tanggal_buat date default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
  v_kode text := upper(btrim(coalesce(p_kode, '')));
  v_arah text := lower(btrim(coalesce(p_arah, 'beli')));
  v_alasan text := btrim(coalesce(p_alasan, ''));
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_tanggal date := coalesce(p_tanggal_buat, v_today);
  v_status text;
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
      'message', 'Kode saham tidak dikenal: ' || v_kode,
      'warnings', '[]'::jsonb
    );
  end if;

  if p_sekuritas_id is null or not exists (
    select 1 from public.sekuritas s
    where s.id = p_sekuritas_id and s.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_arah not in ('beli', 'jual') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Arah rencana harus beli atau jual.', 'warnings', '[]'::jsonb
    );
  end if;

  if length(v_alasan) < 10 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Alasan rencana wajib diisi minimal 10 karakter.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_harga_rencana is null or p_harga_rencana <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Harga rencana harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_lembar_rencana is null or p_lembar_rencana <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Lembar rencana harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_tanggal > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal rencana tidak boleh masa depan.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_arah = 'beli' then
    if p_target_jual is null or p_stop_loss is null then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Rencana beli wajib memiliki target jual dan stop loss.',
        'warnings', '[]'::jsonb
      );
    end if;

    if p_target_jual <= p_harga_rencana then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Target jual harus lebih tinggi dari harga rencana.',
        'warnings', '[]'::jsonb
      );
    end if;

    if p_stop_loss >= p_harga_rencana then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Stop loss harus lebih rendah dari harga rencana.',
        'warnings', '[]'::jsonb
      );
    end if;
  end if;

  if p_target_jual is not null and p_target_jual <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Target jual harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_stop_loss is not null and p_stop_loss <= 0 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Stop loss harus lebih dari 0.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_id is not null then
    select r.status into v_status
    from public.rencana_trading r
    where r.id = p_id and r.user_id = v_user;

    if not found then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
        'message', 'Rencana tidak ditemukan.', 'warnings', '[]'::jsonb
      );
    end if;

    if v_status not in ('aktif', 'sebagian') then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Rencana yang sudah selesai tidak dapat diubah.',
        'warnings', '[]'::jsonb
      );
    end if;
  end if;

  begin
    if p_id is null then
      insert into public.rencana_trading (
        user_id, sekuritas_id, kode_saham, arah, alasan,
        harga_rencana, target_jual, stop_loss, lembar_rencana,
        tanggal_buat, status
      ) values (
        v_user, p_sekuritas_id, v_kode, v_arah, v_alasan,
        p_harga_rencana, p_target_jual, p_stop_loss, p_lembar_rencana,
        v_tanggal, 'aktif'
      )
      returning id into v_id;
    else
      update public.rencana_trading r
      set sekuritas_id = p_sekuritas_id,
          kode_saham = v_kode,
          arah = v_arah,
          alasan = v_alasan,
          harga_rencana = p_harga_rencana,
          target_jual = p_target_jual,
          stop_loss = p_stop_loss,
          lembar_rencana = p_lembar_rencana,
          tanggal_buat = v_tanggal
      where r.id = p_id and r.user_id = v_user;

      v_id := p_id;
    end if;
  exception
    when unique_violation then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message',
          'Sudah ada rencana aktif untuk saham, broker, dan arah yang sama. '
          || 'Selesaikan atau batalkan rencana lama terlebih dahulu.',
        'warnings', '[]'::jsonb
      );
    when check_violation then
      v_msg := sqlerrm;
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Rencana ditolak. Periksa harga, target, stop loss, dan lembar.',
        'warnings', '[]'::jsonb
      );
    when others then
      v_msg := sqlerrm;
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Rencana tidak dapat disimpan.',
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
-- rpc_evaluasi_rencana
-- ============================================================

create or replace function public.rpc_evaluasi_rencana(
  p_rencana_id uuid,
  p_status text,
  p_evaluasi text,
  p_aturan jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_evaluasi text := btrim(coalesce(p_evaluasi, ''));
  v_arah text;
  v_status_lama text;
  v_terealisasi integer := 0;
begin
  if v_user is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.',
      'warnings', '[]'::jsonb
    );
  end if;

  select r.arah, r.status into v_arah, v_status_lama
  from public.rencana_trading r
  where r.id = p_rencana_id and r.user_id = v_user;

  if not found then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Rencana tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_status_lama not in ('aktif', 'sebagian') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Rencana ini sudah dievaluasi sebelumnya.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_status not in ('tercapai', 'batal', 'kedaluwarsa') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Status evaluasi harus tercapai, batal, atau kedaluwarsa.',
      'warnings', '[]'::jsonb
    );
  end if;

  if length(v_evaluasi) < 10 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Evaluasi wajib diisi minimal 10 karakter.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_aturan is not null and jsonb_typeof(p_aturan) <> 'object' then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Aturan evaluasi harus berupa objek JSON.',
      'warnings', '[]'::jsonb
    );
  end if;

  select coalesce(sum(t.lembar), 0)::integer
    into v_terealisasi
  from public.transaksi t
  where t.user_id = v_user
    and t.rencana_id = p_rencana_id
    and t.tipe = v_arah;

  update public.rencana_trading r
  set status = v_status,
      evaluasi_akhir = v_evaluasi,
      evaluasi_jsonb = coalesce(p_aturan, r.evaluasi_jsonb),
      lembar_terealisasi = greatest(v_terealisasi, 0)
  where r.id = p_rencana_id and r.user_id = v_user;

  return jsonb_build_object(
    'ok', true, 'id', p_rencana_id, 'error_code', null, 'message', null,
    'warnings', '[]'::jsonb
  );
end;
$$;

-- ============================================================
-- rpc_skor_disiplin
-- ============================================================

create or replace function public.rpc_skor_disiplin(
  p_mulai date default null,
  p_sampai date default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_mulai date := coalesce(p_mulai, date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date);
  v_sampai date := coalesce(p_sampai, (now() at time zone 'Asia/Jakarta')::date);
  v_total integer := 0;
  v_alasan integer := 0;
  v_tepat integer := 0;
  v_jual_rencana integer := 0;
  v_jual_patuh integer := 0;
  v_rencana_selesai integer := 0;
  v_rencana_dievaluasi integer := 0;
  v_bobot numeric := 0;
  v_poin numeric := 0;
  v_skor numeric;
  v_nilai numeric;
  v_komponen jsonb := '{}'::jsonb;
  v_saran text;
  v_level text;
  v_confidence text;
  v_pesan text;
  v_row record;
  v_hari_bursa integer;
  v_tgl_catat date;
  v_ada_kalender boolean;
  v_label text;
  v_bobot_komponen numeric;
  v_terendah text;
  v_terendah_nilai numeric := 2;
begin
  if v_user is null then
    return jsonb_build_object(
      'skor', null, 'level', 'Skor awal', 'confidence', 'low',
      'sample_size', 0, 'komponen', '{}'::jsonb,
      'saran', 'Login ulang untuk menghitung skor disiplin.',
      'pesan', 'Sesi tidak valid.', 'periode', jsonb_build_object(
        'mulai', v_mulai, 'sampai', v_sampai
      )
    );
  end if;

  if v_mulai > v_sampai then
    return jsonb_build_object(
      'skor', null, 'level', 'Skor awal', 'confidence', 'low',
      'sample_size', 0, 'komponen', '{}'::jsonb,
      'saran', 'Perbaiki rentang tanggal: mulai harus sebelum sampai.',
      'pesan', 'Periode tidak valid.', 'periode', jsonb_build_object(
        'mulai', v_mulai, 'sampai', v_sampai
      )
    );
  end if;

  select count(*) into v_total
  from public.transaksi t
  where t.user_id = v_user
    and t.tanggal between v_mulai and v_sampai;

  select count(*) into v_alasan
  from public.transaksi t
  where t.user_id = v_user
    and t.tanggal between v_mulai and v_sampai
    and t.alasan_kategori is not null;

  -- Ketepatan mencatat: non-impor, dicatat maksimal 1 hari bursa setelah tanggal.
  for v_row in
    select
      t.tanggal,
      (t.created_at at time zone 'Asia/Jakarta')::date as tgl_catat
    from public.transaksi t
    where t.user_id = v_user
      and t.tanggal between v_mulai and v_sampai
      and t.import_batch_id is null
  loop
    v_tgl_catat := v_row.tgl_catat;

    if v_tgl_catat <= v_row.tanggal then
      v_tepat := v_tepat + 1;
    else
      select exists (
        select 1 from public.hari_bursa hb
        where hb.tanggal > v_row.tanggal
          and hb.tanggal <= v_tgl_catat
      ) into v_ada_kalender;

      if v_ada_kalender then
        select count(*) into v_hari_bursa
        from public.hari_bursa hb
        where hb.tanggal > v_row.tanggal
          and hb.tanggal <= v_tgl_catat
          and hb.is_trading_day;
      else
        select count(*) into v_hari_bursa
        from generate_series(
          v_row.tanggal + 1, v_tgl_catat, interval '1 day'
        ) d
        where extract(isodow from d) < 6;
      end if;

      if v_hari_bursa <= 1 then
        v_tepat := v_tepat + 1;
      end if;
    end if;
  end loop;

  select
    count(*),
    count(*) filter (
      where r.target_jual is not null
        and r.stop_loss is not null
        and t.harga between r.stop_loss and r.target_jual
    )
    into v_jual_rencana, v_jual_patuh
  from public.transaksi t
  join public.rencana_trading r
    on r.id = t.rencana_id and r.user_id = t.user_id
  where t.user_id = v_user
    and t.tipe = 'jual'
    and t.tanggal between v_mulai and v_sampai
    and t.rencana_id is not null;

  select
    count(*),
    count(*) filter (where r.evaluasi_akhir is not null)
    into v_rencana_selesai, v_rencana_dievaluasi
  from public.rencana_trading r
  where r.user_id = v_user
    and r.status in ('tercapai', 'batal', 'kedaluwarsa')
    and (r.updated_at at time zone 'Asia/Jakarta')::date
      between v_mulai and v_sampai;

  if v_jual_rencana > 0 then
    v_nilai := round(v_jual_patuh::numeric / v_jual_rencana, 4);
    v_bobot_komponen := 40;
    v_bobot := v_bobot + v_bobot_komponen;
    v_poin := v_poin + v_bobot_komponen * v_nilai;
    v_komponen := v_komponen || jsonb_build_object(
      'kepatuhan_rencana', jsonb_build_object(
        'bobot', 40, 'nilai', v_nilai,
        'poin', round(v_bobot_komponen * v_nilai, 2),
        'pembilang', v_jual_patuh, 'penyebut', v_jual_rencana
      )
    );
    v_terendah := 'kepatuhan_rencana';
    v_terendah_nilai := v_nilai;
  end if;

  if v_total > 0 then
    v_nilai := round(v_alasan::numeric / v_total, 4);
    v_bobot_komponen := 30;
    v_bobot := v_bobot + v_bobot_komponen;
    v_poin := v_poin + v_bobot_komponen * v_nilai;
    v_komponen := v_komponen || jsonb_build_object(
      'kelengkapan_alasan', jsonb_build_object(
        'bobot', 30, 'nilai', v_nilai,
        'poin', round(v_bobot_komponen * v_nilai, 2),
        'pembilang', v_alasan, 'penyebut', v_total
      )
    );
    if v_nilai < v_terendah_nilai then
      v_terendah := 'kelengkapan_alasan';
      v_terendah_nilai := v_nilai;
    end if;
  end if;

  if v_total > 0 then
    v_nilai := round(v_tepat::numeric / v_total, 4);
    v_bobot_komponen := 20;
    v_bobot := v_bobot + v_bobot_komponen;
    v_poin := v_poin + v_bobot_komponen * v_nilai;
    v_komponen := v_komponen || jsonb_build_object(
      'ketepatan_mencatat', jsonb_build_object(
        'bobot', 20, 'nilai', v_nilai,
        'poin', round(v_bobot_komponen * v_nilai, 2),
        'pembilang', v_tepat, 'penyebut', v_total
      )
    );
    if v_nilai < v_terendah_nilai then
      v_terendah := 'ketepatan_mencatat';
      v_terendah_nilai := v_nilai;
    end if;
  end if;

  if v_rencana_selesai > 0 then
    v_nilai := round(v_rencana_dievaluasi::numeric / v_rencana_selesai, 4);
    v_bobot_komponen := 10;
    v_bobot := v_bobot + v_bobot_komponen;
    v_poin := v_poin + v_bobot_komponen * v_nilai;
    v_komponen := v_komponen || jsonb_build_object(
      'evaluasi_rencana', jsonb_build_object(
        'bobot', 10, 'nilai', v_nilai,
        'poin', round(v_bobot_komponen * v_nilai, 2),
        'pembilang', v_rencana_dievaluasi, 'penyebut', v_rencana_selesai
      )
    );
    if v_nilai < v_terendah_nilai then
      v_terendah := 'evaluasi_rencana';
      v_terendah_nilai := v_nilai;
    end if;
  end if;

  if v_bobot > 0 then
    v_skor := round(100 * v_poin / v_bobot, 2);
  else
    v_skor := null;
  end if;

  if v_total < 5 then
    v_level := 'Skor awal';
    v_confidence := 'low';
    v_pesan := 'Skor awal — butuh minimal 5 transaksi.';
  elsif v_skor is null then
    v_level := 'Skor awal';
    v_confidence := 'low';
    v_pesan := 'Belum ada komponen yang bisa dihitung.';
  else
    v_pesan := null;
    v_confidence := case
      when v_total < 20 then 'medium'
      else 'high'
    end;

    if v_skor < 30 then
      v_level := 'Semai';
    elsif v_skor < 60 then
      v_level := 'Bertumbuh';
    elsif v_skor < 85 then
      v_level := 'Terlatih';
    else
      v_level := 'Otodisiplin';
    end if;
  end if;

  v_label := case v_terendah
    when 'kepatuhan_rencana' then
      'Hubungkan transaksi jual dengan rencana dan patuhi rentang target–stop.'
    when 'kelengkapan_alasan' then
      'Isi alasan kategori di setiap transaksi, termasuk saat cut loss.'
    when 'ketepatan_mencatat' then
      'Catat transaksi pada hari yang sama atau paling lambat satu hari bursa berikutnya.'
    when 'evaluasi_rencana' then
      'Tulis evaluasi pada rencana yang sudah selesai.'
    else
      'Mulai catat minimal 5 transaksi lengkap dengan alasan dan rencana.'
  end;

  if v_total < 5 then
    v_saran := 'Skor awal — catat minimal 5 transaksi dengan alasan agar prosesmu bisa dinilai.';
  elsif v_total < 20 then
    v_saran := v_label || ' Butuh minimal 20 transaksi agar skor lebih stabil.';
  else
    v_saran := v_label;
  end if;

  return jsonb_build_object(
    'skor', v_skor,
    'level', v_level,
    'confidence', v_confidence,
    'sample_size', v_total,
    'komponen', v_komponen,
    'saran', v_saran,
    'pesan', v_pesan,
    'periode', jsonb_build_object('mulai', v_mulai, 'sampai', v_sampai)
  );
end;
$$;

-- ============================================================
-- rpc_dividen_simpan
-- ============================================================

create or replace function public.rpc_dividen_simpan(
  p_id uuid default null,
  p_sekuritas_id uuid default null,
  p_kode text default null,
  p_tipe text default 'tunai',
  p_tanggal_ex date default null,
  p_tanggal_bayar date default null,
  p_jumlah_per_lembar numeric default null,
  p_lembar_tambahan integer default null,
  p_pajak_pct numeric default 0.10,
  p_total_bruto numeric default null,
  p_total_bersih numeric default null,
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
  v_tipe text := lower(btrim(coalesce(p_tipe, 'tunai')));
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_pajak numeric := coalesce(p_pajak_pct, 0.10);
  v_lembar_dipegang integer := 0;
  v_bruto numeric;
  v_bersih numeric;
  v_tanggal_acuan date;
  v_warnings jsonb := '[]'::jsonb;
  v_msg text;
  v_tipe_lama text;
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
      'message', 'Kode saham tidak dikenal: ' || v_kode,
      'warnings', '[]'::jsonb
    );
  end if;

  if p_sekuritas_id is null or not exists (
    select 1 from public.sekuritas s
    where s.id = p_sekuritas_id and s.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Broker tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if v_tipe not in ('tunai', 'saham') then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tipe dividen harus tunai atau saham.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal_bayar is null then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal bayar wajib diisi.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal_bayar > v_today then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message',
        'Tanggal bayar tidak boleh masa depan. Catat dividen setelah dibayar.',
      'warnings', '[]'::jsonb
    );
  end if;

  if p_tanggal_ex is not null and p_tanggal_ex > p_tanggal_bayar then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Tanggal ex tidak boleh setelah tanggal bayar.',
      'warnings', '[]'::jsonb
    );
  end if;

  if v_pajak < 0 or v_pajak > 1 then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
      'message', 'Pajak harus antara 0% dan 100%.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_id is not null and not exists (
    select 1 from public.dividen d
    where d.id = p_id and d.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Dividen tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  if p_id is not null then
    select d.tipe into v_tipe_lama
    from public.dividen d
    where d.id = p_id and d.user_id = v_user;

    if v_tipe_lama <> v_tipe then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message',
          'Tipe dividen tidak dapat diubah. Hapus lalu catat ulang dengan tipe yang benar.',
        'warnings', '[]'::jsonb
      );
    end if;
  end if;

  if p_id is null and p_client_request_id is not null then
    select d.id into v_id
    from public.dividen d
    where d.user_id = v_user
      and d.client_request_id = p_client_request_id;

    if found then
      return jsonb_build_object(
        'ok', true, 'id', v_id, 'error_code', null, 'message', null,
        'warnings', jsonb_build_array('DUPLICATE_REQUEST')
      );
    end if;
  end if;

  if v_tipe = 'tunai' then
    if p_jumlah_per_lembar is null or p_jumlah_per_lembar < 0 then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Jumlah dividen per lembar wajib diisi.',
        'warnings', '[]'::jsonb
      );
    end if;

    if p_total_bruto is not null and p_total_bruto < 0 then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Total bruto tidak boleh negatif.', 'warnings', '[]'::jsonb
      );
    end if;

    v_tanggal_acuan := coalesce(p_tanggal_ex, p_tanggal_bayar);

    -- Hitung lembar yang dipegang pada tanggal ex (bila ada).
    perform public.fn_replay_core(v_user, v_tanggal_acuan);

    select coalesce(sum(l.lembar_sisa), 0)::integer
      into v_lembar_dipegang
    from pg_temp.tmp_lots l
    where l.user_id = v_user
      and l.sekuritas_id = p_sekuritas_id
      and l.kode_saham = v_kode;

    if p_total_bruto is not null then
      v_bruto := round(p_total_bruto, 2);
    else
      v_bruto := round(v_lembar_dipegang * p_jumlah_per_lembar, 2);
    end if;

    if v_bruto <= 0 then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message',
          'Tidak ada lembar pada tanggal ex. Isi total bruto manual bila dividen tetap diterima.',
        'warnings', '[]'::jsonb
      );
    end if;

    if p_total_bersih is not null then
      v_bersih := round(p_total_bersih, 2);
    else
      v_bersih := round(v_bruto * (1 - v_pajak), 2);
    end if;

    if v_bersih < 0 or v_bersih > v_bruto then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Total bersih harus antara 0 dan total bruto.',
        'warnings', '[]'::jsonb
      );
    end if;

    if v_lembar_dipegang = 0 and p_total_bruto is not null then
      v_warnings := v_warnings || jsonb_build_array(
        'Tidak ada lembar pada tanggal ex; total bruto memakai nilai manual.'
      );
    end if;
  else
    if p_lembar_tambahan is null or p_lembar_tambahan <= 0 then
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Lembar tambahan dividen saham wajib lebih dari 0.',
        'warnings', '[]'::jsonb
      );
    end if;

    v_bruto := null;
    v_bersih := null;
    v_pajak := 0;
  end if;

  begin
    if p_id is null then
      insert into public.dividen (
        user_id, sekuritas_id, kode_saham, tipe, tanggal_ex, tanggal_bayar,
        jumlah_per_lembar, lembar_tambahan, pajak_pct,
        total_bruto, total_bersih, catatan, client_request_id
      ) values (
        v_user, p_sekuritas_id, v_kode, v_tipe, p_tanggal_ex, p_tanggal_bayar,
        case when v_tipe = 'tunai' then p_jumlah_per_lembar else null end,
        case when v_tipe = 'saham' then p_lembar_tambahan else null end,
        v_pajak, v_bruto, v_bersih, p_catatan, p_client_request_id
      )
      returning id into v_id;
    else
      update public.dividen d
      set sekuritas_id = p_sekuritas_id,
          kode_saham = v_kode,
          tipe = v_tipe,
          tanggal_ex = p_tanggal_ex,
          tanggal_bayar = p_tanggal_bayar,
          jumlah_per_lembar = case
            when v_tipe = 'tunai' then p_jumlah_per_lembar else null
          end,
          lembar_tambahan = case
            when v_tipe = 'saham' then p_lembar_tambahan else null
          end,
          pajak_pct = v_pajak,
          total_bruto = v_bruto,
          total_bersih = v_bersih,
          catatan = p_catatan,
          client_request_id = coalesce(p_client_request_id, d.client_request_id)
      where d.id = p_id and d.user_id = v_user;

      v_id := p_id;
    end if;
  exception
    when unique_violation then
      if p_id is null and p_client_request_id is not null then
        select d.id into v_id
        from public.dividen d
        where d.user_id = v_user
          and d.client_request_id = p_client_request_id;

        if found then
          return jsonb_build_object(
            'ok', true, 'id', v_id, 'error_code', null, 'message', null,
            'warnings', jsonb_build_array('DUPLICATE_REQUEST')
          );
        end if;
      end if;

      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'CONFLICT',
        'message', 'Dividen bentrok dengan data yang sudah ada.',
        'warnings', '[]'::jsonb
      );
    when check_violation then
      v_msg := sqlerrm;
      return jsonb_build_object(
        'ok', false, 'id', null, 'error_code', 'VALIDATION_ERROR',
        'message', 'Dividen ditolak. Periksa tipe, tanggal, dan nilai.',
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
        'message', 'Dividen tidak dapat disimpan.',
        'warnings', '[]'::jsonb
      );
  end;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'error_code', null, 'message', null,
    'warnings', v_warnings
  );
end;
$$;

-- ============================================================
-- rpc_dividen_hapus
-- ============================================================

create or replace function public.rpc_dividen_hapus(p_id uuid)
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
    select 1 from public.dividen d
    where d.id = p_id and d.user_id = v_user
  ) then
    return jsonb_build_object(
      'ok', false, 'id', null, 'error_code', 'NOT_FOUND',
      'message', 'Dividen tidak ditemukan.', 'warnings', '[]'::jsonb
    );
  end if;

  begin
    delete from public.dividen d
    where d.id = p_id and d.user_id = v_user;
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
        'message', 'Dividen tidak dapat dihapus.',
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
-- rpc_win_rate_per_alasan
-- ============================================================

create or replace function public.rpc_win_rate_per_alasan(
  p_mulai date default null,
  p_sampai date default null
) returns table (
  alasan text,
  jumlah_trade integer,
  total_realized numeric,
  win_rate numeric,
  avg_return_pct numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with batas as (
    select
      coalesce(
        p_mulai,
        date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date
      ) as mulai,
      coalesce(
        p_sampai,
        (now() at time zone 'Asia/Jakarta')::date
      ) as sampai
  ), trx as (
    select
      t.id,
      t.alasan_kategori,
      sum(a.realized_pl) as realized,
      sum(a.modal_keluar) as modal
    from public.transaksi t
    join public.jual_lot_allocations a
      on a.trx_jual_id = t.id and a.user_id = t.user_id
    cross join batas b
    where t.user_id = auth.uid()
      and t.tipe = 'jual'
      and t.tanggal between b.mulai and b.sampai
    group by t.id, t.alasan_kategori
  )
  select
    coalesce(x.alasan_kategori, 'tanpa_alasan') as alasan,
    count(*)::integer as jumlah_trade,
    round(sum(x.realized), 2) as total_realized,
    round(
      100.0 * count(*) filter (where x.realized > 0) / nullif(count(*), 0),
      2
    ) as win_rate,
    round(
      avg(
        case
          when x.modal > 0 then 100.0 * x.realized / x.modal
          else null
        end
      ),
      2
    ) as avg_return_pct
  from trx x
  group by coalesce(x.alasan_kategori, 'tanpa_alasan')
  order by 3 desc nulls last, 2 desc;
$$;

-- ============================================================
-- Grant/revoke
-- ============================================================

revoke all on function public.rpc_rencana_simpan(
  uuid, uuid, text, text, text, numeric, numeric, numeric, integer, date
) from public, anon, authenticated;
revoke all on function public.rpc_evaluasi_rencana(
  uuid, text, text, jsonb
) from public, anon, authenticated;
revoke all on function public.rpc_skor_disiplin(date, date)
  from public, anon, authenticated;
revoke all on function public.rpc_dividen_simpan(
  uuid, uuid, text, text, date, date, numeric, integer, numeric, numeric, numeric, text, text
) from public, anon, authenticated;
revoke all on function public.rpc_dividen_hapus(uuid)
  from public, anon, authenticated;
revoke all on function public.rpc_win_rate_per_alasan(date, date)
  from public, anon, authenticated;

grant execute on function public.rpc_rencana_simpan(
  uuid, uuid, text, text, text, numeric, numeric, numeric, integer, date
) to authenticated;
grant execute on function public.rpc_evaluasi_rencana(
  uuid, text, text, jsonb
) to authenticated;
grant execute on function public.rpc_skor_disiplin(date, date)
  to authenticated;
grant execute on function public.rpc_dividen_simpan(
  uuid, uuid, text, text, date, date, numeric, integer, numeric, numeric, numeric, text, text
) to authenticated;
grant execute on function public.rpc_dividen_hapus(uuid)
  to authenticated;
grant execute on function public.rpc_win_rate_per_alasan(date, date)
  to authenticated;
