-- ============================================================
-- 004_rls.sql
-- Jurnal Saham IDX — Personal Edition
-- Test RLS & grant (T16, T32, §11.7):
-- - anon: select semua tabel & view ditolak / 0 baris.
-- - user kedua: select/insert/update/delete data user lain ditolak.
-- - authenticated: select data sendiri ada.
-- - authenticated: insert harga_harian, posisi_lots, transaksi ditolak.
-- - service_role: bypass RLS.
--
-- Jalankan di database lokal / PGlite, dalam transaksi yang
-- di-rollback.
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

-- ============================================================
-- Fixture: user A (pemilik data) dan user B (penyusup)
-- ============================================================
select set_config('request.jwt.claim.sub',
  '00000000-0000-0000-0000-0000000000a1', true);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'rls-a@test.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'rls-b@test.local');

insert into public.sekuritas (id, user_id, nama, fee_beli, fee_jual) values
  ('00000000-0000-0000-0000-000000000a11',
   '00000000-0000-0000-0000-0000000000a1', 'Broker A1', 0, 0),
  ('00000000-0000-0000-0000-000000000a12',
   '00000000-0000-0000-0000-0000000000a1', 'Broker A2', 0, 0),
  ('00000000-0000-0000-0000-000000000b11',
   '00000000-0000-0000-0000-0000000000b2', 'Broker B1', 0, 0);

insert into public.arus_dana
  (user_id, sekuritas_id, tanggal, tipe, arah, jumlah, catatan)
values
  ('00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-000000000a11',
   '2025-01-02', 'setoran', 'masuk', 10000000, 'Modal RLS A');

insert into public.watchlist (user_id, kode_saham, target_beli, catatan)
values
  ('00000000-0000-0000-0000-0000000000a1', 'BBRI', 9000, 'Watchlist RLS A');

insert into public.harga_manual (user_id, kode_saham, tanggal, close_price)
values
  ('00000000-0000-0000-0000-0000000000a1', 'BBRI', '2025-01-02', 9000);

insert into public.harga_harian (kode_saham, tanggal, close_price, sumber)
values ('BBRI', '2025-01-02', 9000, 'eod');

insert into public.notifikasi
  (user_id, tipe, judul, isi, dedupe_key)
values
  ('00000000-0000-0000-0000-0000000000a1', 'harga', 'Judul RLS',
   'Isi notifikasi RLS', 'rls-004-a');

insert into public.reminder_dismissed (user_id, jenis, kode_saham, tanggal)
values
  ('00000000-0000-0000-0000-0000000000a1', 'harga_manual', 'BBRI', '2025-01-02');

insert into public.import_batches
  (user_id, nama_file, sumber, idempotency_key, status)
values
  ('00000000-0000-0000-0000-0000000000a1', 'rls.csv', 'csv', 'rls-004-batch', 'selesai');

do $$
declare
  v_buy_bri jsonb;
  v_sell_bri jsonb;
  v_trf jsonb;
  v_div jsonb;
  v_ren jsonb;
  v_buy_tlkm jsonb;
  v_split jsonb;
begin
  v_buy_bri := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-06', p_kode => 'BBRI', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000a11',
    p_lembar => 500, p_harga => 1000, p_fee_pct => 0);
  if v_buy_bri->>'ok' <> 'true' then
    raise exception 'fixture beli BBRI gagal: %', v_buy_bri;
  end if;

  v_sell_bri := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-08', p_kode => 'BBRI', p_tipe => 'jual',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000a11',
    p_lembar => 100, p_harga => 1100, p_fee_pct => 0);
  if v_sell_bri->>'ok' <> 'true' then
    raise exception 'fixture jual BBRI gagal: %', v_sell_bri;
  end if;

  v_trf := public.rpc_transfer_simpan(
    p_tanggal => '2025-01-09', p_kode => 'BBRI',
    p_sekuritas_asal => '00000000-0000-0000-0000-000000000a11',
    p_sekuritas_tujuan => '00000000-0000-0000-0000-000000000a12',
    p_lembar => 50, p_biaya => 0);
  if v_trf->>'ok' <> 'true' then
    raise exception 'fixture transfer gagal: %', v_trf;
  end if;

  v_div := public.rpc_dividen_simpan(
    p_sekuritas_id => '00000000-0000-0000-0000-000000000a11',
    p_kode => 'BBRI', p_tipe => 'tunai',
    p_tanggal_ex => '2025-01-10', p_tanggal_bayar => '2025-01-15',
    p_jumlah_per_lembar => 10, p_pajak_pct => 0);
  if v_div->>'ok' <> 'true' then
    raise exception 'fixture dividen gagal: %', v_div;
  end if;

  v_ren := public.rpc_rencana_simpan(
    p_sekuritas_id => '00000000-0000-0000-0000-000000000a11',
    p_kode => 'BBRI', p_arah => 'jual',
    p_alasan => 'Rencana jual pengujian RLS yang cukup panjang.',
    p_harga_rencana => 1100, p_target_jual => 1200, p_stop_loss => 900,
    p_lembar_rencana => 100, p_tanggal_buat => '2025-01-07');
  if v_ren->>'ok' <> 'true' then
    raise exception 'fixture rencana gagal: %', v_ren;
  end if;

  v_buy_tlkm := public.rpc_transaksi_simpan(
    p_tanggal => '2025-01-05', p_kode => 'TLKM', p_tipe => 'beli',
    p_sekuritas_id => '00000000-0000-0000-0000-000000000a11',
    p_lembar => 100, p_harga => 1000, p_fee_pct => 0);
  if v_buy_tlkm->>'ok' <> 'true' then
    raise exception 'fixture beli TLKM gagal: %', v_buy_tlkm;
  end if;

  v_split := public.rpc_aksi_korporasi_simpan(
    p_kode => 'TLKM', p_jenis => 'split', p_tanggal => '2025-01-07',
    p_rasio_lama => 1, p_rasio_baru => 2);
  if v_split->>'ok' <> 'true' then
    raise exception 'fixture split TLKM gagal: %', v_split;
  end if;

  perform public.fn_snapshot_user(
    '00000000-0000-0000-0000-0000000000a1', '2025-01-20');
end;
$$;

-- ============================================================
-- T16 — anon: seluruh tabel & view ditolak / 0 baris
-- ============================================================
do $$
declare
  v_rels text[] := array[
    'profiles', 'saham', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'posisi_lots', 'jual_lot_allocations', 'posisi_saham',
    'arus_dana', 'dividen', 'aksi_korporasi', 'aksi_korporasi_kompensasi',
    'aksi_korporasi_lot_allocations', 'realized_korporasi',
    'transfer_saham', 'transfer_lot_allocations', 'watchlist',
    'snapshot_portofolio', 'harga_harian', 'harga_manual', 'benchmark_ihsg',
    'hari_bursa', 'notifikasi', 'reminder_dismissed', 'log_perubahan',
    'sync_log', 'v_cash_ledger', 'v_posisi_total', 'v_posisi_aktif',
    'v_kas_broker'
  ];
  v_rel text;
  v_cnt bigint;
  v_denied integer := 0;
  v_zero integer := 0;
  v_leak text := '';
begin
  foreach v_rel in array v_rels loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_rel) into v_cnt;
      execute 'reset role';
      if v_cnt = 0 then
        v_zero := v_zero + 1;
      else
        v_leak := v_leak || v_rel || '=' || v_cnt || ' ';
      end if;
    exception when others then
      begin
        execute 'reset role';
      exception when others then
        null;
      end;
      v_denied := v_denied + 1;
    end;
  end loop;

  perform pg_temp.tc_report(
    'T16', 'RLS anon: semua tabel & view ditolak/0 baris',
    v_leak = '',
    format('ditolak=%s nol=%s bocor=%s',
      v_denied, v_zero, coalesce(nullif(v_leak, ''), '-')));
end;
$$;

-- ============================================================
-- T32 — anon select view keuangan ditolak
-- ============================================================
do $$
declare
  v_views text[] := array[
    'v_cash_ledger', 'v_posisi_total', 'v_posisi_aktif', 'v_kas_broker'
  ];
  v_view text;
  v_cnt bigint;
  v_leak text := '';
  v_checked integer := 0;
begin
  foreach v_view in array v_views loop
    begin
      execute 'set local role anon';
      execute format('select count(*) from public.%I', v_view) into v_cnt;
      execute 'reset role';
      v_checked := v_checked + 1;
      if v_cnt <> 0 then
        v_leak := v_leak || v_view || '=' || v_cnt || ' ';
      end if;
    exception when others then
      begin
        execute 'reset role';
      exception when others then
        null;
      end;
      v_checked := v_checked + 1;
    end;
  end loop;

  perform pg_temp.tc_report(
    'T32', 'RLS anon: view v_cash_ledger/v_posisi_total/v_posisi_aktif/v_kas_broker ditolak',
    v_leak = '' and v_checked = 4,
    format('diperiksa=%s bocor=%s', v_checked, coalesce(nullif(v_leak, ''), '-')));
end;
$$;

-- ============================================================
-- T16b — user kedua: tidak bisa baca/tulis data user A
-- ============================================================
do $$
declare
  v_A uuid := '00000000-0000-0000-0000-0000000000a1';
  v_B uuid := '00000000-0000-0000-0000-0000000000b2';
  v_rels text[] := array[
    'profiles', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'posisi_lots', 'jual_lot_allocations', 'posisi_saham',
    'arus_dana', 'dividen', 'aksi_korporasi', 'aksi_korporasi_kompensasi',
    'aksi_korporasi_lot_allocations', 'realized_korporasi',
    'transfer_saham', 'transfer_lot_allocations', 'watchlist',
    'snapshot_portofolio', 'harga_manual', 'notifikasi',
    'reminder_dismissed', 'log_perubahan', 'sync_log',
    'v_cash_ledger', 'v_posisi_total', 'v_posisi_aktif', 'v_kas_broker'
  ];
  v_rel text;
  v_cnt bigint;
  v_has_uid boolean;
  v_leak text := '';
  v_upd_sek integer := -1;
  v_upd_prof integer := -1;
  v_del_watch integer := -1;
  v_del_notif integer := -1;
  v_spoof_arus boolean := false;
  v_spoof_watch boolean := false;
  v_sek_nama text;
  v_watch_a integer;
  v_notif_a integer;
begin
  perform set_config('request.jwt.claim.sub', v_B::text, true);
  execute 'set local role authenticated';

  foreach v_rel in array v_rels loop
    begin
      select exists(
        select 1 from pg_catalog.pg_attribute a
        where a.attrelid = to_regclass(format('public.%I', v_rel))
          and a.attname = 'user_id'
          and a.attnum > 0
          and not a.attisdropped
      ) into v_has_uid;

      if v_has_uid then
        -- Hitung khusus baris milik user A (baris milik B sendiri sah).
        execute format('select count(*) from public.%I where user_id = $1', v_rel)
          into v_cnt using v_A;
      else
        execute format('select count(*) from public.%I', v_rel) into v_cnt;
      end if;

      if v_cnt <> 0 then
        v_leak := v_leak || v_rel || '=' || v_cnt || ' ';
      end if;
    exception when others then
      null; -- ditolak juga memenuhi syarat
    end;
  end loop;

  update public.sekuritas set nama = 'HACK' where user_id = v_A;
  get diagnostics v_upd_sek = row_count;

  update public.profiles set nama = 'HACK' where user_id = v_A;
  get diagnostics v_upd_prof = row_count;

  delete from public.watchlist where user_id = v_A;
  get diagnostics v_del_watch = row_count;

  delete from public.notifikasi where user_id = v_A;
  get diagnostics v_del_notif = row_count;

  begin
    insert into public.arus_dana
      (user_id, sekuritas_id, tanggal, tipe, arah, jumlah)
    values
      (v_A, '00000000-0000-0000-0000-000000000a11',
       '2025-01-16', 'setoran', 'masuk', 1);
  exception when others then
    v_spoof_arus := true;
  end;

  begin
    insert into public.watchlist (user_id, kode_saham)
    values (v_A, 'TLKM');
  exception when others then
    v_spoof_watch := true;
  end;

  execute 'reset role';

  -- Verifikasi sebagai superuser: data A utuh.
  select nama into v_sek_nama from public.sekuritas
  where id = '00000000-0000-0000-0000-000000000a11';
  select count(*) into v_watch_a from public.watchlist where user_id = v_A;
  select count(*) into v_notif_a from public.notifikasi where user_id = v_A;

  perform pg_temp.tc_report(
    'T16b', 'RLS user kedua: select 0, update/delete 0, insert palsu ditolak',
    v_leak = ''
      and v_upd_sek = 0 and v_upd_prof = 0
      and v_del_watch = 0 and v_del_notif = 0
      and v_spoof_arus and v_spoof_watch
      and v_sek_nama = 'Broker A1'
      and v_watch_a = 1 and v_notif_a = 1,
    format('bocor=%s upd_sek=%s upd_prof=%s del_watch=%s del_notif=%s spoof_arus=%s spoof_watch=%s',
      coalesce(nullif(v_leak, ''), '-'), v_upd_sek, v_upd_prof,
      v_del_watch, v_del_notif, v_spoof_arus, v_spoof_watch));
end;
$$;

-- ============================================================
-- T16c — authenticated: data sendiri terlihat
-- ============================================================
do $$
declare
  v_A uuid := '00000000-0000-0000-0000-0000000000a1';
  v_rels text[] := array[
    'profiles', 'sekuritas', 'import_batches', 'rencana_trading',
    'transaksi', 'posisi_lots', 'jual_lot_allocations', 'posisi_saham',
    'arus_dana', 'dividen', 'aksi_korporasi',
    'aksi_korporasi_lot_allocations', 'transfer_saham',
    'transfer_lot_allocations', 'watchlist', 'snapshot_portofolio',
    'harga_manual', 'notifikasi', 'reminder_dismissed',
    'v_cash_ledger', 'v_posisi_total', 'v_posisi_aktif', 'v_kas_broker'
  ];
  v_rel text;
  v_cnt bigint;
  v_empty text := '';
  v_profiles integer;
  v_sekuritas integer;
begin
  perform set_config('request.jwt.claim.sub', v_A::text, true);
  execute 'set local role authenticated';

  foreach v_rel in array v_rels loop
    begin
      execute format('select count(*) from public.%I', v_rel) into v_cnt;
      if v_cnt <= 0 then
        v_empty := v_empty || v_rel || ' ';
      end if;
    exception when others then
      v_empty := v_empty || v_rel || '(err) ';
    end;
  end loop;

  select count(*) into v_profiles from public.profiles;
  select count(*) into v_sekuritas from public.sekuritas;

  execute 'reset role';

  perform pg_temp.tc_report(
    'T16c', 'RLS authenticated: data sendiri terlihat (isolasi profil & broker)',
    v_empty = '' and v_profiles = 1 and v_sekuritas = 2,
    format('kosong=%s profiles=%s sekuritas=%s',
      coalesce(nullif(v_empty, ''), '-'), v_profiles, v_sekuritas));
end;
$$;

-- ============================================================
-- T16d — authenticated: direct write tabel terlarang ditolak
-- ============================================================
do $$
declare
  v_A uuid := '00000000-0000-0000-0000-0000000000a1';
  v_harga_denied boolean := false;
  v_lots_denied boolean := false;
  v_trans_denied boolean := false;
  v_state_harga text;
  v_state_lots text;
  v_state_trans text;
begin
  perform set_config('request.jwt.claim.sub', v_A::text, true);
  execute 'set local role authenticated';

  begin
    insert into public.harga_harian (kode_saham, tanggal, close_price, sumber)
    values ('BBRI', '2025-01-03', 9500, 'eod');
  exception when others then
    get stacked diagnostics v_state_harga = returned_sqlstate;
    v_harga_denied := true;
  end;

  begin
    insert into public.posisi_lots
      (user_id, sekuritas_id, kode_saham, sumber, tanggal_beli,
       sumber_seq, lembar_awal, lembar_sisa, modal_sisa, harga_net)
    values
      (v_A, '00000000-0000-0000-0000-000000000a11', 'BBRI', 'koreksi',
       '2025-01-03', 999, 1, 1, 1000, 1000);
  exception when others then
    get stacked diagnostics v_state_lots = returned_sqlstate;
    v_lots_denied := true;
  end;

  begin
    insert into public.transaksi
      (user_id, sekuritas_id, tanggal, kode_saham, tipe, lembar, harga, fee_pct)
    values
      (v_A, '00000000-0000-0000-0000-000000000a11', '2025-01-03',
       'BBRI', 'beli', 1, 1000, 0);
  exception when others then
    get stacked diagnostics v_state_trans = returned_sqlstate;
    v_trans_denied := true;
  end;

  execute 'reset role';

  perform pg_temp.tc_report(
    'T16d', 'RLS authenticated: insert harga_harian/posisi_lots/transaksi ditolak',
    v_harga_denied and v_lots_denied and v_trans_denied
      and v_state_harga = '42501'
      and v_state_lots = '42501'
      and v_state_trans = '42501',
    format('harga=%s(%s) lots=%s(%s) transaksi=%s(%s)',
      v_harga_denied, v_state_harga, v_lots_denied, v_state_lots,
      v_trans_denied, v_state_trans));
end;
$$;

-- ============================================================
-- T16e — service_role bypass RLS
-- ============================================================
do $$
declare
  v_profiles integer;
  v_sekuritas integer;
  v_transaksi integer;
begin
  execute 'set local role service_role';
  select count(*) into v_profiles from public.profiles;
  select count(*) into v_sekuritas from public.sekuritas;
  select count(*) into v_transaksi from public.transaksi;
  execute 'reset role';

  perform pg_temp.tc_report(
    'T16e', 'service_role bypass RLS (melihat data semua user)',
    v_profiles = 2 and v_sekuritas = 3 and v_transaksi = 3,
    format('profiles=%s sekuritas=%s transaksi=%s',
      v_profiles, v_sekuritas, v_transaksi));
end;
$$;

-- ============================================================
-- Hasil (dibaca runner sebelum rollback)
-- ============================================================
select no, nama, ok, detail from test_hasil order by no;

rollback;
