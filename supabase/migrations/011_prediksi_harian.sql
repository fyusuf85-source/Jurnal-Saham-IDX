-- Tabel hasil prediksi harga saham (ML)
create table if not exists public.prediksi_harian (
  id uuid primary key default gen_random_uuid(),
  kode_saham text not null,
  tanggal_data date not null,
  tanggal_prediksi date not null,
  close_terakhir numeric,
  prediksi_close numeric,
  arah text check (arah in ('naik', 'turun', 'netral')),
  akurasi_arah numeric,
  mae numeric,
  model text default 'ridge-regression',
  created_at timestamptz not null default now(),
  unique (kode_saham, tanggal_prediksi)
);
create index if not exists idx_prediksi_harian_tanggal on public.prediksi_harian (tanggal_prediksi);
