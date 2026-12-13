-- ============================================================
-- 003_schema_support.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §4.4 + delta §18.2.2–§18.2.5
--
-- Catatan:
-- - Semua FK kepemilikan ditambahkan di 004_constraints.sql.
-- - aksi_korporasi_lot_allocations memakai model in-place (tanpa lot_tujuan_id).
-- - Harga cash compensation berada di aksi_korporasi_kompensasi (input user),
--   bukan di tabel hasil replay.
-- ============================================================

-- ---------- arus_dana ----------
-- Hanya event kas manual. Beli/jual/dividen tunai/biaya transfer dihitung
-- di v_cash_ledger agar tidak double count.
create table public.arus_dana (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  tanggal date not null,
  tipe text not null
    check (tipe in ('setoran','penarikan','biaya','bunga','koreksi')),
  arah text not null check (arah in ('masuk','keluar')),
  jumlah numeric(20,2) not null check (jumlah > 0),
  catatan text,
  sumber text not null default 'manual'
    check (sumber in ('manual','impor','sistem')),
  referensi_id uuid,
  kode_saham text references public.saham(kode),
  metadata jsonb,
  client_request_id text,
  created_at timestamptz not null default now(),
  constraint arus_dana_arah_ck check (
    (tipe in ('setoran','bunga') and arah = 'masuk')
    or (tipe in ('penarikan','biaya') and arah = 'keluar')
    or tipe = 'koreksi'
  ),
  constraint arus_dana_hmetd_ck check (
    tipe <> 'koreksi'
    or coalesce(metadata->>'jenis', '') <> 'hmetd'
    or kode_saham is not null
  )
);

create unique index uq_arus_dana_client_request
  on public.arus_dana (user_id, client_request_id)
  where client_request_id is not null;

-- ---------- dividen ----------
create table public.dividen (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  kode_saham text not null references public.saham(kode),
  tipe text not null default 'tunai' check (tipe in ('tunai','saham')),
  tanggal_ex date,
  tanggal_bayar date not null,
  jumlah_per_lembar numeric(20,4) check (jumlah_per_lembar >= 0),
  lembar_tambahan integer check (lembar_tambahan > 0),
  pajak_pct numeric(6,4) not null default 0.10
    check (pajak_pct between 0 and 1),
  total_bruto numeric(20,2) check (total_bruto >= 0),
  total_bersih numeric(20,2) check (total_bersih >= 0),
  catatan text,
  client_request_id text,
  created_at timestamptz not null default now(),
  constraint dividen_tunai_ck check (
    tipe <> 'tunai' or (
      jumlah_per_lembar is not null
      and total_bruto is not null
      and total_bersih is not null
    )
  ),
  constraint dividen_saham_ck check (
    tipe <> 'saham' or lembar_tambahan is not null
  )
);

create unique index uq_dividen_client_request
  on public.dividen (user_id, client_request_id)
  where client_request_id is not null;

-- ---------- aksi_korporasi (split/reverse split) ----------
create table public.aksi_korporasi (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  jenis text not null check (jenis in ('split','reverse_split')),
  tanggal_efektif date not null,
  rasio_lama integer not null check (rasio_lama > 0),
  rasio_baru integer not null check (rasio_baru > 0),
  catatan text,
  client_request_id text,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham, jenis, tanggal_efektif),
  check ((jenis = 'split' and rasio_baru > rasio_lama)
      or (jenis = 'reverse_split' and rasio_baru < rasio_lama))
);

create unique index uq_aksi_client_request
  on public.aksi_korporasi (user_id, client_request_id)
  where client_request_id is not null;

-- ---------- aksi_korporasi_kompensasi (INPUT USER) ----------
-- Harga kompensasi pecahan reverse split. Persisten; tidak dihapus replay.
create table public.aksi_korporasi_kompensasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  harga numeric(20,4) not null check (harga > 0),
  tanggal date not null,
  bukti text,
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, sekuritas_id)
);

-- ---------- aksi_korporasi_lot_allocations (HASIL REPLAY) ----------
-- Jejak before/after per lot. Lot dimutasi in-place, bukan diturunkan.
create table public.aksi_korporasi_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  lot_id uuid not null,
  kuantitas_teoritis numeric(24,8) not null check (kuantitas_teoritis >= 0),
  lembar_sebelum integer not null check (lembar_sebelum >= 0),
  lembar_sesudah integer not null check (lembar_sesudah >= 0),
  kuantitas_pecahan numeric(24,8) not null default 0
    check (kuantitas_pecahan >= 0),
  modal_sebelum numeric(20,2) not null check (modal_sebelum >= 0),
  modal_sesudah numeric(20,2) not null check (modal_sesudah >= 0),
  modal_pecahan numeric(20,2) not null default 0 check (modal_pecahan >= 0),
  modal_dialihkan_dari_lot_id uuid,
  status text not null
    check (status in ('menunggu_harga','selesai','perlu_konfirmasi')),
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, lot_id)
);

-- ---------- realized_korporasi (HASIL REPLAY) ----------
create table public.realized_korporasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  aksi_korporasi_id uuid not null,
  sekuritas_id uuid not null,
  lot_id uuid not null,
  lembar_pecahan numeric(24,8) not null check (lembar_pecahan > 0),
  modal_pecahan numeric(20,2) not null check (modal_pecahan >= 0),
  harga_kompensasi numeric(20,4) not null check (harga_kompensasi > 0),
  nilai_kompensasi numeric(20,2) not null check (nilai_kompensasi >= 0),
  realized_pl numeric(20,2) not null,
  created_at timestamptz not null default now(),
  unique (user_id, aksi_korporasi_id, lot_id)
);

-- ---------- transfer_saham ----------
create table public.transfer_saham (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  sekuritas_asal uuid not null,
  sekuritas_tujuan uuid not null,
  lembar integer not null check (lembar > 0),
  biaya numeric(20,2) not null default 0 check (biaya >= 0),
  catatan text,
  client_request_id text,
  created_at timestamptz not null default now(),
  check (sekuritas_asal <> sekuritas_tujuan)
);

create unique index uq_transfer_client_request
  on public.transfer_saham (user_id, client_request_id)
  where client_request_id is not null;

-- ---------- transfer_lot_allocations (dibangun saat replay) ----------
create table public.transfer_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  transfer_id uuid not null,
  lot_asal_id uuid not null,
  lot_tujuan_id uuid not null,
  lembar integer not null check (lembar > 0),
  harga_net numeric(20,4) not null check (harga_net >= 0),
  created_at timestamptz not null default now(),
  unique (transfer_id, lot_asal_id)
);

-- ---------- watchlist ----------
create table public.watchlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  target_beli numeric(20,4) check (target_beli > 0),
  catatan text,
  urutan integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham)
);

-- ---------- snapshot_portofolio ----------
create table public.snapshot_portofolio (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid,
  tanggal date not null,
  nilai_porto numeric(20,2) not null default 0 check (nilai_porto >= 0),
  nilai_kas numeric(20,2) not null default 0,
  total numeric(20,2) generated always as (nilai_porto + nilai_kas) stored,
  sumber_harga text not null default 'eod'
    check (sumber_harga in ('eod','manual','fallback')),
  created_at timestamptz not null default now()
);

-- NULL = baris total, tetap unik (PostgreSQL 15+).
create unique index uq_snapshot
  on public.snapshot_portofolio (user_id, sekuritas_id, tanggal)
  nulls not distinct;

-- ---------- harga ----------
create table public.harga_harian (
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  open_price numeric(20,4),
  high_price numeric(20,4),
  low_price numeric(20,4),
  close_price numeric(20,4) not null check (close_price > 0),
  volume bigint,
  sumber text not null default 'eod',
  updated_at timestamptz not null default now(),
  primary key (kode_saham, tanggal)
);

create table public.harga_manual (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kode_saham text not null references public.saham(kode),
  tanggal date not null,
  close_price numeric(20,4) not null check (close_price > 0),
  catatan text,
  created_at timestamptz not null default now(),
  unique (user_id, kode_saham, tanggal)
);

create table public.benchmark_ihsg (
  tanggal date primary key,
  close numeric(20,4) not null check (close > 0)
);

-- ---------- kalender bursa ----------
create table public.hari_bursa (
  tanggal date primary key,
  is_trading_day boolean not null default true,
  keterangan text,
  sumber text,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------- notifikasi ----------
-- INSERT hanya lewat fungsi definer (lihat §18.1.1 dan 009_rls_grants.sql).
create table public.notifikasi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tipe text not null,
  judul text not null,
  isi text not null,
  referensi_id uuid,
  referensi_kode text,
  dibaca boolean not null default false,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table public.reminder_dismissed (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  jenis text not null,
  kode_saham text,
  tanggal date not null,
  created_at timestamptz not null default now(),
  unique nulls not distinct (user_id, jenis, kode_saham, tanggal)
);

-- ---------- audit ----------
create table public.log_perubahan (
  id bigint generated always as identity primary key,
  user_id uuid,
  tabel text not null,
  record_id uuid,
  aksi text not null check (aksi in ('insert','update','delete')),
  data_lama jsonb,
  data_baru jsonb,
  created_at timestamptz not null default now()
);

-- ---------- log cron/price (service only) ----------
create table public.sync_log (
  id bigint generated always as identity primary key,
  jenis text not null,
  status text not null check (status in ('sukses','gagal','sebagian')),
  detail jsonb,
  created_at timestamptz not null default now()
);
