-- ============================================================
-- 005_helpers.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §18.7, §4.5, §4.8
-- ============================================================

-- ---------- Fee: satu rumus untuk replay, kas, dan RPC ----------
create or replace function public.fn_harga_net_beli(
  p_harga numeric,
  p_fee_pct numeric
) returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_harga * (1 + p_fee_pct), 4);
$$;

create or replace function public.fn_harga_net_jual(
  p_harga numeric,
  p_fee_pct numeric
) returns numeric
language sql
immutable
strict
set search_path = ''
as $$
  select round(p_harga * (1 - p_fee_pct), 4);
$$;

-- ---------- Harga efektif (manual menang pada tanggal sama) ----------
create or replace function public.fn_harga_efektif(
  p_user uuid,
  p_kode text,
  p_tanggal date
) returns table (close_price numeric, sumber text, tanggal date)
language sql
stable
security invoker
set search_path = ''
as $$
  select round(x.close_price * coalesce((
           select exp(sum(ln(k.rasio_lama::numeric / k.rasio_baru)))
           from public.aksi_korporasi k
           where k.user_id = p_user and k.kode_saham = p_kode
             and k.tanggal_efektif > x.tanggal
             and k.tanggal_efektif <= p_tanggal
         ), 1), 4), x.sumber, x.tanggal
  from (
    select m.close_price, 'manual'::text as sumber, m.tanggal
    from public.harga_manual m
    where m.user_id = p_user
      and m.kode_saham = p_kode
      and m.tanggal <= p_tanggal
    union all
    select h.close_price, 'eod'::text as sumber, h.tanggal
    from public.harga_harian h
    where h.kode_saham = p_kode
      and h.tanggal <= p_tanggal
  ) x
  order by x.tanggal desc, (x.sumber = 'manual') desc
  limit 1;
$$;

-- ---------- Saldo kas per broker atau total ----------
create or replace function public.fn_saldo_kas(
  p_user uuid,
  p_sekuritas uuid,
  p_sampai date
) returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(x.amount), 0)::numeric(20,2)
  from (
    select case when a.arah = 'masuk' then a.jumlah else -a.jumlah end as amount
    from public.arus_dana a
    where a.user_id = p_user
      and (p_sekuritas is null or a.sekuritas_id = p_sekuritas)
      and a.tanggal <= p_sampai

    union all
    select -round(t.lembar * public.fn_harga_net_beli(t.harga, t.fee_pct), 2)
    from public.transaksi t
    where t.user_id = p_user
      and (p_sekuritas is null or t.sekuritas_id = p_sekuritas)
      and t.tanggal <= p_sampai
      and t.tipe = 'beli'

    union all
    select round(t.lembar * public.fn_harga_net_jual(t.harga, t.fee_pct), 2)
    from public.transaksi t
    where t.user_id = p_user
      and (p_sekuritas is null or t.sekuritas_id = p_sekuritas)
      and t.tanggal <= p_sampai
      and t.tipe = 'jual'

    union all
    select d.total_bersih
    from public.dividen d
    where d.user_id = p_user
      and (p_sekuritas is null or d.sekuritas_id = p_sekuritas)
      and d.tanggal_bayar <= p_sampai
      and d.tipe = 'tunai'

    union all
    select -tr.biaya
    from public.transfer_saham tr
    where tr.user_id = p_user
      and (p_sekuritas is null or tr.sekuritas_asal = p_sekuritas)
      and tr.tanggal <= p_sampai
      and tr.biaya > 0
  ) x;
$$;

-- ---------- Fee transaksi: default per tipe, bukan satu default ----------
create or replace function public.fn_fee_transaksi()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_fee_beli numeric(6,4);
  v_fee_jual numeric(6,4);
  v_def_beli numeric(6,4);
  v_def_jual numeric(6,4);
begin
  if new.user_id is null then
    raise exception 'VALIDATION_ERROR: user_id wajib diisi.' using errcode = '23502';
  end if;

  if v_uid is not null and new.user_id is distinct from v_uid then
    raise exception 'FORBIDDEN: user_id tidak sesuai sesi.' using errcode = '42501';
  end if;

  select s.fee_beli, s.fee_jual, p.fee_default_beli, p.fee_default_jual
    into v_fee_beli, v_fee_jual, v_def_beli, v_def_jual
  from public.sekuritas s
  join public.profiles p on p.user_id = s.user_id
  where s.id = new.sekuritas_id and s.user_id = new.user_id;

  if not found then
    raise exception 'BROKER_NOT_OWNED: broker tidak ditemukan untuk user ini.'
      using errcode = '23503';
  end if;

  if new.fee_pct is null then
    if new.tipe = 'beli' and new.sumber_beli = 'hmetd' then
      new.fee_pct := 0;
    elsif new.tipe = 'beli' then
      new.fee_pct := coalesce(v_fee_beli, v_def_beli);
    else
      new.fee_pct := coalesce(v_fee_jual, v_def_jual);
    end if;
  end if;

  if new.fee_pct < 0 or new.fee_pct > 0.05 then
    raise exception 'VALIDATION_ERROR: fee_pct harus 0 sampai 0,05.' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger trg_fee_transaksi
before insert on public.transaksi
for each row execute function public.fn_fee_transaksi();

-- ---------- Modal disetor cache ----------
create or replace function public.fn_update_modal_disetor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    update public.profiles p
    set modal_disetor_cache = coalesce((
      select sum(case
        when a.tipe = 'setoran' then a.jumlah
        when a.tipe = 'penarikan' then -a.jumlah
        else 0
      end)
      from public.arus_dana a
      where a.user_id = old.user_id
    ), 0)
    where p.user_id = old.user_id;
  end if;

  v_user := case when tg_op = 'DELETE' then old.user_id else new.user_id end;

  update public.profiles p
  set modal_disetor_cache = coalesce((
    select sum(case
      when a.tipe = 'setoran' then a.jumlah
      when a.tipe = 'penarikan' then -a.jumlah
      else 0
    end)
    from public.arus_dana a
    where a.user_id = v_user
  ), 0)
  where p.user_id = v_user;

  return null;
end;
$$;

create trigger trg_modal_disetor
after insert or update or delete on public.arus_dana
for each row execute function public.fn_update_modal_disetor();

-- ---------- Audit generik (append-only) ----------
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

create trigger trg_log_transaksi
after insert or update or delete on public.transaksi
for each row execute function public.fn_log_perubahan();

create trigger trg_log_arus
after insert or update or delete on public.arus_dana
for each row execute function public.fn_log_perubahan();

create trigger trg_log_rencana
after insert or update or delete on public.rencana_trading
for each row execute function public.fn_log_perubahan();

create trigger trg_log_transfer
after insert or update or delete on public.transfer_saham
for each row execute function public.fn_log_perubahan();

create trigger trg_log_dividen
after insert or update or delete on public.dividen
for each row execute function public.fn_log_perubahan();

create trigger trg_log_aksi
after insert or update or delete on public.aksi_korporasi
for each row execute function public.fn_log_perubahan();

-- ---------- Guard hapus broker ----------
create or replace function public.fn_guard_sekuritas_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.transaksi where sekuritas_id = old.id)
     or exists (select 1 from public.arus_dana where sekuritas_id = old.id)
     or exists (select 1 from public.posisi_lots where sekuritas_id = old.id)
     or exists (select 1 from public.transfer_saham
                where sekuritas_asal = old.id or sekuritas_tujuan = old.id)
     or exists (select 1 from public.dividen where sekuritas_id = old.id)
     or exists (select 1 from public.rencana_trading where sekuritas_id = old.id)
  then
    raise exception 'Broker masih memiliki data. Hapus atau pindahkan transaksi terlebih dahulu.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger trg_guard_sekuritas_delete
before delete on public.sekuritas
for each row execute function public.fn_guard_sekuritas_delete();

-- ---------- Profil otomatis untuk user baru ----------
create or replace function public.fn_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, nama)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1))
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger trg_profile_new_user
after insert on auth.users
for each row execute function public.fn_handle_new_user();
