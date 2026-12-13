-- ============================================================
-- 002_schema_core.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §4.3 + delta §18.2.1, §18.2.2
--
-- Catatan:
-- - FK kepemilikan (user_id, ...) TIDAK dibuat di sini.
--   Semua composite FK ditambahkan di 004_constraints.sql.
-- - FK ke auth.users dan master saham tetap inline.
-- ============================================================

-- ---------- profiles ----------
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nama text,
  fee_default_beli numeric(6,4) not null default 0.0015
    check (fee_default_beli between 0 and 0.05),
  fee_default_jual numeric(6,4) not null default 0.0025
    check (fee_default_jual between 0 and 0.05),
  modal_disetor_cache numeric(20,2) not null default 0,
  snapshot_usang_sejak date,
  timezone text not null default 'Asia/Jakarta',
  locale text not null default 'id-ID',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated
before update on public.profiles
for each row execute function public.fn_set_updated_at();

-- ---------- saham (master, read-only untuk user) ----------
create table public.saham (
  kode text primary key check (kode ~ '^[A-Z]{4}$'),
  nama text not null,
  sektor text,
  papan text,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ---------- sekuritas (broker) ----------
create table public.sekuritas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama text not null,
  fee_beli numeric(6,4) not null default 0.0015
    check (fee_beli between 0 and 0.05),
  fee_jual numeric(6,4) not null default 0.0025
    check (fee_jual between 0 and 0.05),
  warna text not null default '#2563eb',
  is_aktif boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, nama)
);

-- ---------- import_batches ----------
-- Dibuat sebelum transaksi agar FK import_batch_id bisa ditambahkan di 004.
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  nama_file text,
  sumber text,
  idempotency_key text not null,
  jumlah_baris integer not null default 0,
  sukses integer not null default 0,
  gagal integer not null default 0,
  status text not null default 'validating'
    check (status in ('validating','importing','selesai','gagal','dibatalkan')),
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

-- ---------- rencana_trading ----------
create table public.rencana_trading (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  kode_saham text not null references public.saham(kode),
  arah text not null default 'beli' check (arah in ('beli','jual')),
  alasan text not null check (length(alasan) >= 10),
  harga_rencana numeric(20,4) not null check (harga_rencana > 0),
  target_jual numeric(20,4) check (target_jual > 0),
  stop_loss numeric(20,4) check (stop_loss > 0),
  lembar_rencana integer not null check (lembar_rencana > 0),
  lembar_terealisasi integer not null default 0 check (lembar_terealisasi >= 0),
  tanggal_buat date not null default (now() at time zone 'Asia/Jakarta')::date,
  status text not null default 'aktif'
    check (status in ('aktif','sebagian','tercapai','batal','kedaluwarsa')),
  evaluasi_akhir text,
  evaluasi_jsonb jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rencana_buy_sanity check (
    arah <> 'beli'
    or (target_jual is not null and stop_loss is not null
        and target_jual > harga_rencana
        and stop_loss < harga_rencana)
  )
);

create trigger trg_rencana_updated
before update on public.rencana_trading
for each row execute function public.fn_set_updated_at();

-- Satu rencana aktif per saham+broker+arah.
create unique index uq_rencana_aktif
  on public.rencana_trading (user_id, sekuritas_id, kode_saham, arah)
  where status in ('aktif','sebagian');

-- ---------- transaksi ----------
create table public.transaksi (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  rencana_id uuid,
  tanggal date not null check (tanggal >= date '2000-01-01'),
  kode_saham text not null references public.saham(kode),
  tipe text not null check (tipe in ('beli','jual')),
  sumber_beli text not null default 'pasar'
    check (sumber_beli in ('pasar','ipo','hmetd')),
  lembar integer not null check (lembar > 0),
  harga numeric(20,4) not null check (harga > 0),
  fee_pct numeric(6,4) not null
    check (fee_pct between 0 and 0.05),
  alasan_kategori text
    check (alasan_kategori in
      ('teknikal','fundamental','ambil_untung','cut_loss','fomo','rebalancing','lainnya')),
  alasan_detail text,
  catatan text,
  is_aturan boolean not null default false,
  external_id text,
  client_request_id text,
  import_batch_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_request_id),
  unique (user_id, external_id)
);

create trigger trg_transaksi_updated
before update on public.transaksi
for each row execute function public.fn_set_updated_at();

-- ---------- posisi_lots ----------
-- modal_sisa = modal Rupiah yang masih melekat pada lot (otoritatif).
-- harga_net  = cache tampilan: round(modal_sisa / lembar_sisa, 4).
-- sumber_seq = seq event asal; dipakai untuk FIFO deterministik.
-- sumber_prioritas lot: beli=1, dividen_saham=2, transfer_masuk=3.
create table public.posisi_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  kode_saham text not null references public.saham(kode),
  sumber text not null default 'beli'
    check (sumber in ('beli','dividen_saham','transfer_masuk','koreksi')),
  referensi_id uuid,
  transaksi_beli_id uuid,
  tanggal_beli date not null,
  sumber_seq bigint not null,
  sumber_prioritas smallint not null default 1
    check (sumber_prioritas between 1 and 4),
  lembar_awal integer not null check (lembar_awal > 0),
  lembar_sisa integer not null check (lembar_sisa >= 0 and lembar_sisa <= lembar_awal),
  modal_sisa numeric(20,2) not null default 0 check (modal_sisa >= 0),
  harga_net numeric(20,4) not null check (harga_net >= 0),
  created_at timestamptz not null default now(),
  unique (transaksi_beli_id),
  constraint lot_beli_ck check (
    sumber <> 'beli' or transaksi_beli_id is not null
  )
);

-- ---------- jual_lot_allocations ----------
create table public.jual_lot_allocations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trx_jual_id uuid not null,
  lot_id uuid not null,
  tanggal_jual date not null,
  lembar_dialokasikan integer not null check (lembar_dialokasikan > 0),
  harga_jual_net numeric(20,4) not null check (harga_jual_net > 0),
  harga_beli_net numeric(20,4) not null check (harga_beli_net >= 0),
  modal_keluar numeric(20,2) not null default 0 check (modal_keluar >= 0),
  realized_pl numeric(20,2) not null,
  created_at timestamptz not null default now(),
  unique (trx_jual_id, lot_id)
);

-- ---------- posisi_saham (cache agregat) ----------
create table public.posisi_saham (
  user_id uuid not null references auth.users(id) on delete cascade,
  sekuritas_id uuid not null,
  kode_saham text not null references public.saham(kode),
  lembar integer not null default 0 check (lembar >= 0),
  avg_cost numeric(20,4) not null default 0 check (avg_cost >= 0),
  realized_pl numeric(20,2) not null default 0,
  total_modal_beli numeric(20,2) not null default 0
    check (total_modal_beli >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, sekuritas_id, kode_saham)
);
