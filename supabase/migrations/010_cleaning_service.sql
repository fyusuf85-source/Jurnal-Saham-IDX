-- Migration for Cleaning Service Reporting System
create table if not exists public.laporan_cleaning (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  petugas_nama text not null,
  area text not null,
  tugas text not null,
  photo_url text,
  status text not null default 'pending' check (status in ('pending', 'ok', 'ulangi')),
  catatan_pengawas text,
  created_at timestamptz not null default now()
);

-- Indexing for quick filtering
create index if not exists idx_laporan_cleaning_tanggal on public.laporan_cleaning (created_at);
create index if not exists idx_laporan_cleaning_petugas on public.laporan_cleaning (petugas_nama);
