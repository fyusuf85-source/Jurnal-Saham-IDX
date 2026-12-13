-- ============================================================
-- 006_replay.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §18.4, §18.5, §18.6
--
-- Satu mesin replay untuk posisi terkini dan snapshot historis.
-- Hasil ditulis ke temp table; fn_recompute_user mempersist.
-- ============================================================

create or replace function public.fn_replay_core(
  p_user uuid,
  p_sampai date default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff date := coalesce(p_sampai, date '9999-12-31');
  v_event record;
  v_lot record;
  v_broker record;
  v_sek uuid;
  v_sisa integer;
  v_ambil integer;
  v_modal_keluar numeric(20,2);
  v_proceeds numeric(20,2);
  v_realized numeric(20,2);
  v_harga_net numeric(20,4);
  v_modal numeric(20,2);
  v_lot_id uuid;
  v_total_teoritis numeric(24,8);
  v_total_dasar integer;
  v_sisa_bulat integer;
  v_F numeric(24,8);
  v_sisa_pecahan numeric(24,8);
  v_sisa_teoritis numeric(24,8);
  v_pecahan numeric(24,8);
  v_last_lot uuid;
  v_sesudah integer;
  v_lembar_sebelum integer;
  v_modal_sebelum numeric(20,2);
  v_modal_sesudah numeric(20,2);
  v_harga_kompensasi numeric(20,4);
  v_nilai numeric(20,2);
  v_status text;
begin
  if p_user is null then
    raise exception 'VALIDATION_ERROR: user wajib diisi.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));

  drop table if exists pg_temp.tmp_lots;
  drop table if exists pg_temp.tmp_jual_alloc;
  drop table if exists pg_temp.tmp_transfer_alloc;
  drop table if exists pg_temp.tmp_aksi_alloc;
  drop table if exists pg_temp.tmp_realized_korporasi;
  drop table if exists pg_temp.tmp_events;
  drop table if exists pg_temp.tmp_split;

  create temp table tmp_lots (
    id uuid primary key,
    user_id uuid not null,
    sekuritas_id uuid not null,
    kode_saham text not null,
    sumber text not null,
    referensi_id uuid,
    transaksi_beli_id uuid,
    tanggal_beli date not null,
    sumber_seq bigint not null,
    sumber_prioritas smallint not null,
    lembar_awal integer not null,
    lembar_sisa integer not null,
    modal_sisa numeric(20,2) not null,
    harga_net numeric(20,4) not null,
    created_at timestamptz not null
  ) on commit drop;

  create temp table tmp_jual_alloc (
    id uuid primary key,
    user_id uuid not null,
    trx_jual_id uuid not null,
    lot_id uuid not null,
    tanggal_jual date not null,
    lembar_dialokasikan integer not null,
    harga_jual_net numeric(20,4) not null,
    harga_beli_net numeric(20,4) not null,
    modal_keluar numeric(20,2) not null,
    realized_pl numeric(20,2) not null,
    created_at timestamptz not null
  ) on commit drop;

  create temp table tmp_transfer_alloc (
    id uuid primary key,
    user_id uuid not null,
    transfer_id uuid not null,
    lot_asal_id uuid not null,
    lot_tujuan_id uuid not null,
    lembar integer not null,
    harga_net numeric(20,4) not null,
    created_at timestamptz not null
  ) on commit drop;

  create temp table tmp_aksi_alloc (
    id uuid primary key,
    user_id uuid not null,
    aksi_korporasi_id uuid not null,
    sekuritas_id uuid not null,
    lot_id uuid not null,
    kuantitas_teoritis numeric(24,8) not null,
    lembar_sebelum integer not null,
    lembar_sesudah integer not null,
    kuantitas_pecahan numeric(24,8) not null,
    modal_sebelum numeric(20,2) not null,
    modal_sesudah numeric(20,2) not null,
    modal_pecahan numeric(20,2) not null,
    modal_dialihkan_dari_lot_id uuid,
    status text not null,
    created_at timestamptz not null
  ) on commit drop;

  create temp table tmp_realized_korporasi (
    id uuid primary key,
    user_id uuid not null,
    aksi_korporasi_id uuid not null,
    sekuritas_id uuid not null,
    lot_id uuid not null,
    lembar_pecahan numeric(24,8) not null,
    modal_pecahan numeric(20,2) not null,
    harga_kompensasi numeric(20,4) not null,
    nilai_kompensasi numeric(20,2) not null,
    realized_pl numeric(20,2) not null,
    created_at timestamptz not null
  ) on commit drop;

  create temp table tmp_events (
    event_id uuid not null,
    tipe text not null,
    tanggal date not null,
    prioritas smallint not null,
    seq bigint not null,
    sekuritas_id uuid,
    kode_saham text not null,
    lembar integer,
    harga numeric(20,4),
    fee_pct numeric(6,4),
    sumber_beli text,
    sekuritas_asal uuid,
    sekuritas_tujuan uuid,
    rasio_lama integer,
    rasio_baru integer,
    created_at timestamptz not null
  ) on commit drop;

  -- Kalkulasi split per broker. Internal, tidak pernah dipersist.
  create temp table tmp_split (
    lot_id uuid primary key,
    sekuritas_id uuid not null,
    kode_saham text not null,
    tanggal_beli date not null,
    sumber_prioritas smallint not null,
    sumber_seq bigint not null,
    lembar_sebelum integer not null,
    modal_sebelum numeric(20,2) not null,
    teoritis numeric(24,8) not null,
    dasar integer not null,
    frac numeric(24,8) not null,
    sesudah integer not null,
    pecahan numeric(24,8) not null,
    modal_pecahan numeric(20,2) not null,
    modal_sesudah numeric(20,2) not null,
    status text not null
  ) on commit drop;

  insert into tmp_events (
    event_id, tipe, tanggal, prioritas, seq, sekuritas_id, kode_saham,
    lembar, harga, fee_pct, sumber_beli, sekuritas_asal, sekuritas_tujuan,
    rasio_lama, rasio_baru, created_at
  )
  select
    t.id,
    case when t.tipe = 'beli' then 'beli' else 'jual' end,
    t.tanggal,
    case when t.tipe = 'beli' then 1 else 4 end,
    t.seq, t.sekuritas_id, t.kode_saham,
    t.lembar, t.harga, t.fee_pct, t.sumber_beli,
    null::uuid, null::uuid, null::integer, null::integer, t.created_at
  from public.transaksi t
  where t.user_id = p_user and t.tanggal <= v_cutoff

  union all
  select
    d.id, 'dividen_saham', d.tanggal_bayar, 2, d.seq, d.sekuritas_id, d.kode_saham,
    d.lembar_tambahan, null, null, null, null, null, null, null, d.created_at
  from public.dividen d
  where d.user_id = p_user and d.tipe = 'saham' and d.tanggal_bayar <= v_cutoff

  union all
  select
    tr.id, 'transfer', tr.tanggal, 3, tr.seq, null, tr.kode_saham,
    tr.lembar, null, null, null, tr.sekuritas_asal, tr.sekuritas_tujuan,
    null, null, tr.created_at
  from public.transfer_saham tr
  where tr.user_id = p_user and tr.tanggal <= v_cutoff

  union all
  select
    a.id, 'split', a.tanggal_efektif, 0, a.seq, null, a.kode_saham,
    null, null, null, null, null, null, a.rasio_lama, a.rasio_baru, a.created_at
  from public.aksi_korporasi a
  where a.user_id = p_user and a.tanggal_efektif <= v_cutoff;

  for v_event in
    select * from tmp_events
    order by tanggal, prioritas, seq, tipe, event_id
  loop
    if v_event.tipe = 'beli' then
      v_harga_net := public.fn_harga_net_beli(v_event.harga, v_event.fee_pct);
      v_modal := round(v_event.lembar * v_harga_net, 2);

      insert into tmp_lots (
        id, user_id, sekuritas_id, kode_saham, sumber, referensi_id,
        transaksi_beli_id, tanggal_beli, sumber_seq, sumber_prioritas,
        lembar_awal, lembar_sisa, modal_sisa, harga_net, created_at
      ) values (
        md5('lot:beli:' || v_event.event_id::text)::uuid,
        p_user, v_event.sekuritas_id, v_event.kode_saham, 'beli', v_event.event_id,
        v_event.event_id, v_event.tanggal, v_event.seq, 1,
        v_event.lembar, v_event.lembar, v_modal, v_harga_net, v_event.created_at
      );

    elsif v_event.tipe = 'jual' then
      v_sisa := v_event.lembar;

      for v_lot in
        select * from tmp_lots
        where user_id = p_user
          and sekuritas_id = v_event.sekuritas_id
          and kode_saham = v_event.kode_saham
          and lembar_sisa > 0
        order by tanggal_beli, sumber_prioritas, sumber_seq, id
      loop
        exit when v_sisa <= 0;

        v_ambil := least(v_sisa, v_lot.lembar_sisa);

        if v_ambil = v_lot.lembar_sisa then
          v_modal_keluar := v_lot.modal_sisa;
        else
          v_modal_keluar := least(
            v_lot.modal_sisa,
            round(v_lot.modal_sisa * v_ambil / v_lot.lembar_sisa, 2)
          );
        end if;

        v_proceeds := round(
          v_ambil * public.fn_harga_net_jual(v_event.harga, v_event.fee_pct), 2
        );
        v_realized := round(v_proceeds - v_modal_keluar, 2);

        update tmp_lots l set
          lembar_sisa = l.lembar_sisa - v_ambil,
          modal_sisa = l.modal_sisa - v_modal_keluar,
          harga_net = case
            when l.lembar_sisa - v_ambil > 0
            then round((l.modal_sisa - v_modal_keluar) / (l.lembar_sisa - v_ambil), 4)
            else 0
          end
        where l.id = v_lot.id;

        insert into tmp_jual_alloc (
          id, user_id, trx_jual_id, lot_id, tanggal_jual, lembar_dialokasikan,
          harga_jual_net, harga_beli_net, modal_keluar, realized_pl, created_at
        ) values (
          md5('jual:' || v_event.event_id::text || ':' || v_lot.id::text)::uuid,
          p_user, v_event.event_id, v_lot.id, v_event.tanggal, v_ambil,
          public.fn_harga_net_jual(v_event.harga, v_event.fee_pct), v_lot.harga_net,
          v_modal_keluar, v_realized, v_event.created_at
        );

        v_sisa := v_sisa - v_ambil;
      end loop;

      if v_sisa > 0 then
        raise exception 'OVERSELL: jual % lembar % di broker % pada %, tersedia % lembar.',
          v_event.lembar, v_event.kode_saham, v_event.sekuritas_id,
          v_event.tanggal, v_event.lembar - v_sisa
          using errcode = 'P0001';
      end if;

    elsif v_event.tipe = 'transfer' then
      v_sisa := v_event.lembar;

      for v_lot in
        select * from tmp_lots
        where user_id = p_user
          and sekuritas_id = v_event.sekuritas_asal
          and kode_saham = v_event.kode_saham
          and lembar_sisa > 0
        order by tanggal_beli, sumber_prioritas, sumber_seq, id
      loop
        exit when v_sisa <= 0;

        v_ambil := least(v_sisa, v_lot.lembar_sisa);

        if v_ambil = v_lot.lembar_sisa then
          v_modal_keluar := v_lot.modal_sisa;
        else
          v_modal_keluar := least(
            v_lot.modal_sisa,
            round(v_lot.modal_sisa * v_ambil / v_lot.lembar_sisa, 2)
          );
        end if;

        v_harga_net := round(v_modal_keluar / v_ambil, 4);
        v_lot_id := md5('lot:transfer:' || v_event.event_id::text || ':' || v_lot.id::text)::uuid;

        update tmp_lots l set
          lembar_sisa = l.lembar_sisa - v_ambil,
          modal_sisa = l.modal_sisa - v_modal_keluar,
          harga_net = case
            when l.lembar_sisa - v_ambil > 0
            then round((l.modal_sisa - v_modal_keluar) / (l.lembar_sisa - v_ambil), 4)
            else 0
          end
        where l.id = v_lot.id;

        insert into tmp_lots (
          id, user_id, sekuritas_id, kode_saham, sumber, referensi_id,
          transaksi_beli_id, tanggal_beli, sumber_seq, sumber_prioritas,
          lembar_awal, lembar_sisa, modal_sisa, harga_net, created_at
        ) values (
          v_lot_id, p_user, v_event.sekuritas_tujuan, v_event.kode_saham,
          'transfer_masuk', v_event.event_id, null,
          v_lot.tanggal_beli, v_lot.sumber_seq, v_lot.sumber_prioritas,
          v_ambil, v_ambil, v_modal_keluar, v_harga_net, v_event.created_at
        );

        insert into tmp_transfer_alloc (
          id, user_id, transfer_id, lot_asal_id, lot_tujuan_id,
          lembar, harga_net, created_at
        ) values (
          md5('transfer:' || v_event.event_id::text || ':' || v_lot.id::text)::uuid,
          p_user, v_event.event_id, v_lot.id, v_lot_id,
          v_ambil, v_harga_net, v_event.created_at
        );

        v_sisa := v_sisa - v_ambil;
      end loop;

      if v_sisa > 0 then
        raise exception 'TRANSFER_INSUFFICIENT: transfer % lembar % dari broker % pada %, tersedia % lembar.',
          v_event.lembar, v_event.kode_saham, v_event.sekuritas_asal,
          v_event.tanggal, v_event.lembar - v_sisa
          using errcode = 'P0001';
      end if;

    elsif v_event.tipe = 'dividen_saham' then
      insert into tmp_lots (
        id, user_id, sekuritas_id, kode_saham, sumber, referensi_id,
        transaksi_beli_id, tanggal_beli, sumber_seq, sumber_prioritas,
        lembar_awal, lembar_sisa, modal_sisa, harga_net, created_at
      ) values (
        md5('lot:dividen:' || v_event.event_id::text)::uuid,
        p_user, v_event.sekuritas_id, v_event.kode_saham, 'dividen_saham',
        v_event.event_id, null, v_event.tanggal, v_event.seq, 2,
        v_event.lembar, v_event.lembar, 0, 0, v_event.created_at
      );

    elsif v_event.tipe = 'split' then
      for v_broker in
        select distinct l.sekuritas_id
        from tmp_lots l
        where l.user_id = p_user
          and l.kode_saham = v_event.kode_saham
          and l.lembar_sisa > 0
        order by 1
      loop
        v_sek := v_broker.sekuritas_id;

        delete from tmp_split where sekuritas_id = v_sek;

        insert into tmp_split (
          lot_id, sekuritas_id, kode_saham, tanggal_beli, sumber_prioritas,
          sumber_seq, lembar_sebelum, modal_sebelum, teoritis, dasar, frac,
          sesudah, pecahan, modal_pecahan, modal_sesudah, status
        )
        select
          l.id, l.sekuritas_id, l.kode_saham, l.tanggal_beli,
          l.sumber_prioritas, l.sumber_seq, l.lembar_sisa, l.modal_sisa,
          x.teoritis, floor(x.teoritis)::integer, x.teoritis - floor(x.teoritis),
          0, 0, l.modal_sisa, l.modal_sisa, 'selesai'
        from tmp_lots l
        cross join lateral (
          select round(
            l.lembar_sisa::numeric * v_event.rasio_baru / v_event.rasio_lama, 8
          ) as teoritis
        ) x
        where l.user_id = p_user
          and l.sekuritas_id = v_sek
          and l.kode_saham = v_event.kode_saham
          and l.lembar_sisa > 0;

        select coalesce(sum(teoritis), 0), coalesce(sum(dasar), 0)
          into v_total_teoritis, v_total_dasar
        from tmp_split
        where sekuritas_id = v_sek;

        v_sisa_bulat := floor(v_total_teoritis)::integer - v_total_dasar;

        if v_sisa_bulat > 0 then
          update tmp_split s
          set dasar = s.dasar + 1
          where s.lot_id in (
            select x.lot_id
            from tmp_split x
            where x.sekuritas_id = v_sek
            order by x.frac desc, x.tanggal_beli, x.sumber_prioritas,
                     x.sumber_seq, x.lot_id
            limit v_sisa_bulat
          );
        end if;

        update tmp_split
        set sesudah = dasar
        where sekuritas_id = v_sek;

        v_F := v_total_teoritis - floor(v_total_teoritis);

        -- Lot yang tidak lagi memiliki lembar bulat: seluruh modalnya
        -- menjadi entitlement pecahan. Bila total teoritis lot nol
        -- melebihi pecahan broker, sebagian modal dipakai membiayai
        -- lembar bulat lot lain -> tandai perlu konfirmasi.
        select coalesce(sum(teoritis), 0)
          into v_sisa_teoritis
        from tmp_split
        where sekuritas_id = v_sek and sesudah = 0;

        update tmp_split
        set pecahan = teoritis,
            modal_pecahan = modal_sebelum,
            modal_sesudah = 0,
            status = case
              when teoritis <= 0 then 'selesai'
              when v_sisa_teoritis <= v_F + 0.00000001 then 'menunggu_harga'
              else 'perlu_konfirmasi'
            end
        where sekuritas_id = v_sek and sesudah = 0;

        -- Sisa pecahan broker setelah entitlement lot nol lembar
        -- dialokasikan proporsional ke lot yang masih memiliki lembar.
        v_sisa_pecahan := v_F - v_sisa_teoritis;

        if v_sisa_pecahan < 0 then
          v_sisa_pecahan := 0;
        end if;

        select coalesce(sum(teoritis), 0)
          into v_sisa_teoritis
        from tmp_split
        where sekuritas_id = v_sek and sesudah > 0;

        select x.lot_id into v_last_lot
        from tmp_split x
        where x.sekuritas_id = v_sek and x.sesudah > 0
        order by x.tanggal_beli desc, x.sumber_prioritas desc,
                 x.sumber_seq desc, x.lot_id desc
        limit 1;

        for v_lot in
          select * from tmp_split
          where sekuritas_id = v_sek and sesudah > 0
          order by tanggal_beli, sumber_prioritas, sumber_seq, lot_id
        loop
          if v_lot.teoritis > 0 and v_sisa_teoritis > 0 then
            v_pecahan := round(
              v_sisa_pecahan * v_lot.teoritis / v_sisa_teoritis, 8
            );
            if v_pecahan > v_lot.teoritis then
              v_pecahan := v_lot.teoritis;
            end if;
            if v_lot.lot_id = v_last_lot and v_sisa_pecahan > 0 then
              v_pecahan := v_sisa_pecahan;
            end if;

            v_modal_sesudah := round(
              v_lot.modal_sebelum * v_pecahan / v_lot.teoritis, 2
            );
            if v_modal_sesudah > v_lot.modal_sebelum then
              v_modal_sesudah := v_lot.modal_sebelum;
            end if;

            update tmp_split
            set pecahan = v_pecahan,
                modal_pecahan = v_modal_sesudah,
                modal_sesudah = v_lot.modal_sebelum - v_modal_sesudah,
                status = case
                  when v_pecahan > 0 then 'menunggu_harga'
                  else 'selesai'
                end
            where lot_id = v_lot.lot_id;

            v_sisa_pecahan := v_sisa_pecahan - v_pecahan;
            v_sisa_teoritis := v_sisa_teoritis - v_lot.teoritis;
          else
            update tmp_split
            set pecahan = 0, modal_pecahan = 0,
                modal_sesudah = modal_sebelum, status = 'selesai'
            where lot_id = v_lot.lot_id;
          end if;
        end loop;

        -- Harga kompensasi resmi (jika sudah diinput user).
        if exists (
          select 1 from tmp_split
          where sekuritas_id = v_sek and status = 'menunggu_harga'
        ) then
          select k.harga into v_harga_kompensasi
          from public.aksi_korporasi_kompensasi k
          where k.user_id = p_user
            and k.aksi_korporasi_id = v_event.event_id
            and k.sekuritas_id = v_sek;

          if found then
            for v_lot in
              select * from tmp_split
              where sekuritas_id = v_sek
                and status = 'menunggu_harga'
                and pecahan > 0
            loop
              v_nilai := round(v_lot.pecahan * v_harga_kompensasi, 2);

              insert into tmp_realized_korporasi (
                id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
                lembar_pecahan, modal_pecahan, harga_kompensasi,
                nilai_kompensasi, realized_pl, created_at
              ) values (
                md5('realized:' || v_event.event_id::text || ':' || v_lot.lot_id::text)::uuid,
                p_user, v_event.event_id, v_sek, v_lot.lot_id,
                v_lot.pecahan, v_lot.modal_pecahan, v_harga_kompensasi,
                v_nilai, round(v_nilai - v_lot.modal_pecahan, 2), v_event.created_at
              );
            end loop;

            update tmp_split
            set status = 'selesai'
            where sekuritas_id = v_sek
              and status = 'menunggu_harga'
              and pecahan > 0;
          end if;
        end if;

        update tmp_lots l
        set lembar_awal = case
              when s.sesudah > 0 then s.sesudah
              else l.lembar_awal
            end,
            lembar_sisa = s.sesudah,
            modal_sisa = s.modal_sesudah,
            harga_net = case
              when s.sesudah > 0 then round(s.modal_sesudah / s.sesudah, 4)
              else 0
            end
        from tmp_split s
        where l.id = s.lot_id and s.sekuritas_id = v_sek;

        insert into tmp_aksi_alloc (
          id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
          kuantitas_teoritis, lembar_sebelum, lembar_sesudah,
          kuantitas_pecahan, modal_sebelum, modal_sesudah, modal_pecahan,
          modal_dialihkan_dari_lot_id, status, created_at
        )
        select
          md5('aksi:' || v_event.event_id::text || ':' || s.lot_id::text)::uuid,
          p_user, v_event.event_id, s.sekuritas_id, s.lot_id,
          s.teoritis, s.lembar_sebelum, s.sesudah,
          s.pecahan, s.modal_sebelum, s.modal_sesudah, s.modal_pecahan,
          null, s.status, v_event.created_at
        from tmp_split s
        where s.sekuritas_id = v_sek;
      end loop;
    end if;
  end loop;
end;
$$;

-- ============================================================
-- Persistensi replay
-- ============================================================

create or replace function public.fn_recompute_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    raise exception 'VALIDATION_ERROR: user wajib diisi.' using errcode = '22023';
  end if;

  perform public.fn_replay_core(p_user, null);

  -- Anak dulu, induk belakangan (§18.4.8).
  delete from public.realized_korporasi where user_id = p_user;
  delete from public.aksi_korporasi_lot_allocations where user_id = p_user;
  delete from public.jual_lot_allocations where user_id = p_user;
  delete from public.transfer_lot_allocations where user_id = p_user;
  delete from public.posisi_lots where user_id = p_user;
  delete from public.posisi_saham where user_id = p_user;

  insert into public.posisi_lots (
    id, user_id, sekuritas_id, kode_saham, sumber, referensi_id,
    transaksi_beli_id, tanggal_beli, sumber_seq, sumber_prioritas,
    lembar_awal, lembar_sisa, modal_sisa, harga_net, created_at
  )
  select
    id, user_id, sekuritas_id, kode_saham, sumber, referensi_id,
    transaksi_beli_id, tanggal_beli, sumber_seq, sumber_prioritas,
    lembar_awal, lembar_sisa, modal_sisa, harga_net, created_at
  from tmp_lots
  where user_id = p_user;

  insert into public.transfer_lot_allocations (
    id, user_id, transfer_id, lot_asal_id, lot_tujuan_id,
    lembar, harga_net, created_at
  )
  select
    id, user_id, transfer_id, lot_asal_id, lot_tujuan_id,
    lembar, harga_net, created_at
  from tmp_transfer_alloc
  where user_id = p_user;

  insert into public.jual_lot_allocations (
    id, user_id, trx_jual_id, lot_id, tanggal_jual, lembar_dialokasikan,
    harga_jual_net, harga_beli_net, modal_keluar, realized_pl, created_at
  )
  select
    id, user_id, trx_jual_id, lot_id, tanggal_jual, lembar_dialokasikan,
    harga_jual_net, harga_beli_net, modal_keluar, realized_pl, created_at
  from tmp_jual_alloc
  where user_id = p_user;

  insert into public.aksi_korporasi_lot_allocations (
    id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
    kuantitas_teoritis, lembar_sebelum, lembar_sesudah,
    kuantitas_pecahan, modal_sebelum, modal_sesudah, modal_pecahan,
    modal_dialihkan_dari_lot_id, status, created_at
  )
  select
    id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
    kuantitas_teoritis, lembar_sebelum, lembar_sesudah,
    kuantitas_pecahan, modal_sebelum, modal_sesudah, modal_pecahan,
    modal_dialihkan_dari_lot_id, status, created_at
  from tmp_aksi_alloc
  where user_id = p_user;

  insert into public.realized_korporasi (
    id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
    lembar_pecahan, modal_pecahan, harga_kompensasi,
    nilai_kompensasi, realized_pl, created_at
  )
  select
    id, user_id, aksi_korporasi_id, sekuritas_id, lot_id,
    lembar_pecahan, modal_pecahan, harga_kompensasi,
    nilai_kompensasi, realized_pl, created_at
  from tmp_realized_korporasi
  where user_id = p_user;

  insert into public.posisi_saham (
    user_id, sekuritas_id, kode_saham, lembar, avg_cost,
    realized_pl, total_modal_beli, updated_at
  )
  select
    p_user,
    x.sekuritas_id,
    x.kode_saham,
    sum(x.lembar_sisa)::integer,
    case
      when sum(x.lembar_sisa) > 0
      then round(sum(x.modal_sisa) / sum(x.lembar_sisa), 4)
      else 0
    end,
    coalesce(sum(x.realized), 0)::numeric(20,2),
    coalesce(sum(x.modal_sisa), 0)::numeric(20,2),
    now()
  from (
    select
      l.sekuritas_id,
      l.kode_saham,
      l.lembar_sisa,
      l.modal_sisa,
      coalesce((
        select sum(j.realized_pl)
        from tmp_jual_alloc j
        where j.lot_id = l.id
      ), 0)
      + coalesce((
        select sum(r.realized_pl)
        from tmp_realized_korporasi r
        where r.lot_id = l.id
      ), 0) as realized
    from tmp_lots l
    where l.user_id = p_user
  ) x
  group by x.sekuritas_id, x.kode_saham;
end;
$$;

-- Alias kompatibilitas. Tidak boleh punya implementasi kedua.
create or replace function public.fn_replay_ke_temp(
  p_user uuid,
  p_sampai date
) returns void
language sql
security definer
set search_path = ''
as $$
  select public.fn_replay_core(p_user, p_sampai);
$$;

-- ============================================================
-- Snapshot harian (§5.10, §18.4.1)
-- ============================================================

create or replace function public.fn_snapshot_user(
  p_user uuid,
  p_tanggal date default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tanggal date := coalesce(
    p_tanggal,
    (now() at time zone 'Asia/Jakarta')::date
  );
begin
  if p_user is null then
    raise exception 'VALIDATION_ERROR: user wajib diisi.' using errcode = '22023';
  end if;

  perform public.fn_replay_core(p_user, v_tanggal);

  delete from public.snapshot_portofolio
  where user_id = p_user and tanggal = v_tanggal;

  insert into public.snapshot_portofolio (
    user_id, sekuritas_id, tanggal, nilai_porto, nilai_kas, sumber_harga
  )
  select
    p_user,
    s.id,
    v_tanggal,
    coalesce(p.nilai_porto, 0),
    coalesce(public.fn_saldo_kas(p_user, s.id, v_tanggal), 0),
    coalesce(p.sumber, 'fallback')
  from public.sekuritas s
  left join (
    select
      l.sekuritas_id,
      sum(l.lembar_sisa * coalesce(h.close_price, a.avg_cost))::numeric(20,2)
        as nilai_porto,
      case
        when bool_or(h.close_price is null) then 'fallback'
        when bool_or(h.sumber = 'manual') then 'manual'
        else 'eod'
      end as sumber
    from tmp_lots l
    left join lateral public.fn_harga_efektif(
      p_user, l.kode_saham, v_tanggal
    ) h on true
    left join (
      select
        sekuritas_id,
        kode_saham,
        case
          when sum(lembar_sisa) > 0
          then round(sum(modal_sisa) / sum(lembar_sisa), 4)
          else 0
        end as avg_cost
      from tmp_lots
      where user_id = p_user
      group by sekuritas_id, kode_saham
    ) a on a.sekuritas_id = l.sekuritas_id and a.kode_saham = l.kode_saham
    where l.user_id = p_user
      and l.sekuritas_id is not null
      and l.lembar_sisa > 0
    group by l.sekuritas_id
  ) p on p.sekuritas_id = s.id
  where s.user_id = p_user
    and (
      s.is_aktif
      or p.sekuritas_id is not null
      or public.fn_saldo_kas(p_user, s.id, v_tanggal) <> 0
    );

  insert into public.snapshot_portofolio (
    user_id, sekuritas_id, tanggal, nilai_porto, nilai_kas, sumber_harga
  )
  select
    p_user,
    null,
    v_tanggal,
    coalesce(sum(nilai_porto), 0),
    coalesce(sum(nilai_kas), 0),
    case
      when bool_or(sumber_harga = 'fallback') then 'fallback'
      when bool_or(sumber_harga = 'manual') then 'manual'
      else 'eod'
    end
  from public.snapshot_portofolio
  where user_id = p_user
    and tanggal = v_tanggal
    and sekuritas_id is not null;
end;
$$;

create or replace function public.fn_snapshot_harian(
  p_tanggal date default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  for v_user in select user_id from public.profiles loop
    perform public.fn_snapshot_user(v_user, p_tanggal);
  end loop;
end;
$$;
-- ============================================================
-- Trigger replay statement-level (§18.4.9)
-- ============================================================

create or replace function public.fn_replay_trigger_ins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if coalesce(current_setting('app.restore', true), '') = 'on' then
    return null;
  end if;

  for v_user in
    select distinct user_id from new_rows where user_id is not null
  loop
    perform public.fn_recompute_user(v_user);
  end loop;

  return null;
end;
$$;

create or replace function public.fn_replay_trigger_upd()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if coalesce(current_setting('app.restore', true), '') = 'on' then
    return null;
  end if;

  for v_user in
    select u from (
      select user_id as u from new_rows
      union
      select user_id as u from old_rows
    ) x
    where u is not null
  loop
    perform public.fn_recompute_user(v_user);
  end loop;

  return null;
end;
$$;

create or replace function public.fn_replay_trigger_del()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if coalesce(current_setting('app.restore', true), '') = 'on' then
    return null;
  end if;

  for v_user in
    select distinct user_id from old_rows where user_id is not null
  loop
    perform public.fn_recompute_user(v_user);
  end loop;

  return null;
end;
$$;

-- transaksi
create trigger trg_replay_transaksi_ins
after insert on public.transaksi
referencing new table as new_rows
for each statement execute function public.fn_replay_trigger_ins();

create trigger trg_replay_transaksi_upd
after update on public.transaksi
referencing new table as new_rows old table as old_rows
for each statement execute function public.fn_replay_trigger_upd();

create trigger trg_replay_transaksi_del
after delete on public.transaksi
referencing old table as old_rows
for each statement execute function public.fn_replay_trigger_del();

-- transfer_saham
create trigger trg_replay_transfer_ins
after insert on public.transfer_saham
referencing new table as new_rows
for each statement execute function public.fn_replay_trigger_ins();

create trigger trg_replay_transfer_upd
after update on public.transfer_saham
referencing new table as new_rows old table as old_rows
for each statement execute function public.fn_replay_trigger_upd();

create trigger trg_replay_transfer_del
after delete on public.transfer_saham
referencing old table as old_rows
for each statement execute function public.fn_replay_trigger_del();

-- dividen
create trigger trg_replay_dividen_ins
after insert on public.dividen
referencing new table as new_rows
for each statement execute function public.fn_replay_trigger_ins();

create trigger trg_replay_dividen_upd
after update on public.dividen
referencing new table as new_rows old table as old_rows
for each statement execute function public.fn_replay_trigger_upd();

create trigger trg_replay_dividen_del
after delete on public.dividen
referencing old table as old_rows
for each statement execute function public.fn_replay_trigger_del();

-- aksi_korporasi
create trigger trg_replay_aksi_ins
after insert on public.aksi_korporasi
referencing new table as new_rows
for each statement execute function public.fn_replay_trigger_ins();

create trigger trg_replay_aksi_upd
after update on public.aksi_korporasi
referencing new table as new_rows old table as old_rows
for each statement execute function public.fn_replay_trigger_upd();

create trigger trg_replay_aksi_del
after delete on public.aksi_korporasi
referencing old table as old_rows
for each statement execute function public.fn_replay_trigger_del();