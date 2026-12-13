-- ============================================================
-- 009_rls_grants.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §4.7, §4.8, §18.8 (V-1, V-8)
--
-- Matriks:
-- - Direct-write user: profiles (update), sekuritas, arus_dana,
--   watchlist, harga_manual, reminder_dismissed, notifikasi (update/delete).
-- - RPC-only: transaksi, transfer_saham, dividen, aksi_korporasi,
--   aksi_korporasi_kompensasi, rencana_trading, import_batches.
-- - Derived replay/snapshot/audit: SELECT saja.
-- - Shared master: SELECT saja.
-- - sync_log: tanpa policy (service only).
-- ============================================================

-- ---------- RLS semua tabel ----------
alter table public.profiles enable row level security;
alter table public.saham enable row level security;
alter table public.sekuritas enable row level security;
alter table public.import_batches enable row level security;
alter table public.rencana_trading enable row level security;
alter table public.transaksi enable row level security;
alter table public.posisi_lots enable row level security;
alter table public.jual_lot_allocations enable row level security;
alter table public.posisi_saham enable row level security;
alter table public.arus_dana enable row level security;
alter table public.dividen enable row level security;
alter table public.aksi_korporasi enable row level security;
alter table public.aksi_korporasi_kompensasi enable row level security;
alter table public.aksi_korporasi_lot_allocations enable row level security;
alter table public.realized_korporasi enable row level security;
alter table public.transfer_saham enable row level security;
alter table public.transfer_lot_allocations enable row level security;
alter table public.watchlist enable row level security;
alter table public.snapshot_portofolio enable row level security;
alter table public.harga_harian enable row level security;
alter table public.harga_manual enable row level security;
alter table public.benchmark_ihsg enable row level security;
alter table public.hari_bursa enable row level security;
alter table public.notifikasi enable row level security;
alter table public.reminder_dismissed enable row level security;
alter table public.log_perubahan enable row level security;
alter table public.sync_log enable row level security;

-- ---------- Profiles ----------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------- Direct-write user tables ----------
drop policy if exists sekuritas_all on public.sekuritas;
create policy sekuritas_all on public.sekuritas
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists arus_dana_all on public.arus_dana;
create policy arus_dana_all on public.arus_dana
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists watchlist_all on public.watchlist;
create policy watchlist_all on public.watchlist
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists harga_manual_all on public.harga_manual;
create policy harga_manual_all on public.harga_manual
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists reminder_dismissed_all on public.reminder_dismissed;
create policy reminder_dismissed_all on public.reminder_dismissed
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------- Notifikasi: definer insert, user update/delete ----------
drop policy if exists notifikasi_select on public.notifikasi;
create policy notifikasi_select on public.notifikasi
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists notifikasi_update on public.notifikasi;
create policy notifikasi_update on public.notifikasi
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists notifikasi_delete on public.notifikasi;
create policy notifikasi_delete on public.notifikasi
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- Event RPC-only: SELECT saja ----------
drop policy if exists import_batches_select on public.import_batches;
create policy import_batches_select on public.import_batches
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists rencana_trading_select on public.rencana_trading;
create policy rencana_trading_select on public.rencana_trading
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists transaksi_select on public.transaksi;
create policy transaksi_select on public.transaksi
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists dividen_select on public.dividen;
create policy dividen_select on public.dividen
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists aksi_korporasi_select on public.aksi_korporasi;
create policy aksi_korporasi_select on public.aksi_korporasi
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists aksi_kompensasi_select on public.aksi_korporasi_kompensasi;
create policy aksi_kompensasi_select on public.aksi_korporasi_kompensasi
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists transfer_saham_select on public.transfer_saham;
create policy transfer_saham_select on public.transfer_saham
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- Derived replay/snapshot: SELECT saja ----------
drop policy if exists posisi_lots_select on public.posisi_lots;
create policy posisi_lots_select on public.posisi_lots
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists jual_alloc_select on public.jual_lot_allocations;
create policy jual_alloc_select on public.jual_lot_allocations
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists transfer_alloc_select on public.transfer_lot_allocations;
create policy transfer_alloc_select on public.transfer_lot_allocations
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists aksi_alloc_select on public.aksi_korporasi_lot_allocations;
create policy aksi_alloc_select on public.aksi_korporasi_lot_allocations
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists realized_korporasi_select on public.realized_korporasi;
create policy realized_korporasi_select on public.realized_korporasi
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists posisi_saham_select on public.posisi_saham;
create policy posisi_saham_select on public.posisi_saham
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists snapshot_select on public.snapshot_portofolio;
create policy snapshot_select on public.snapshot_portofolio
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists log_perubahan_select on public.log_perubahan;
create policy log_perubahan_select on public.log_perubahan
  for select to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- Shared master: SELECT saja ----------
drop policy if exists saham_read on public.saham;
create policy saham_read on public.saham
  for select to authenticated
  using (true);

drop policy if exists harga_harian_read on public.harga_harian;
create policy harga_harian_read on public.harga_harian
  for select to authenticated
  using (true);

drop policy if exists benchmark_read on public.benchmark_ihsg;
create policy benchmark_read on public.benchmark_ihsg
  for select to authenticated
  using (true);

drop policy if exists hari_bursa_read on public.hari_bursa;
create policy hari_bursa_read on public.hari_bursa
  for select to authenticated
  using (true);

-- sync_log: sengaja tanpa policy.

-- ============================================================
-- Grant/revoke eksplisit (§18.8.2)
-- ============================================================

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
revoke all on schema public from anon;

-- Baca tabel user (semua kecuali sync_log).
grant select on
  public.profiles,
  public.sekuritas,
  public.import_batches,
  public.rencana_trading,
  public.transaksi,
  public.posisi_lots,
  public.jual_lot_allocations,
  public.posisi_saham,
  public.arus_dana,
  public.dividen,
  public.aksi_korporasi,
  public.aksi_korporasi_kompensasi,
  public.aksi_korporasi_lot_allocations,
  public.realized_korporasi,
  public.transfer_saham,
  public.transfer_lot_allocations,
  public.watchlist,
  public.snapshot_portofolio,
  public.harga_harian,
  public.harga_manual,
  public.benchmark_ihsg,
  public.hari_bursa,
  public.notifikasi,
  public.reminder_dismissed,
  public.log_perubahan,
  public.saham
to authenticated;

-- Direct-write user.
grant insert, update, delete on
  public.sekuritas,
  public.arus_dana,
  public.watchlist,
  public.harga_manual,
  public.reminder_dismissed
to authenticated;

grant update on public.profiles to authenticated;
grant update, delete on public.notifikasi to authenticated;

-- View.
grant select on
  public.v_cash_ledger,
  public.v_posisi_total,
  public.v_posisi_aktif,
  public.v_kas_broker
to authenticated;

-- Helper yang dipanggil RPC/view invoker.
grant execute on function public.fn_harga_efektif(uuid, text, date) to authenticated;
grant execute on function public.fn_harga_net_beli(numeric, numeric) to authenticated;
grant execute on function public.fn_harga_net_jual(numeric, numeric) to authenticated;
grant execute on function public.fn_replay_validasi(date) to authenticated;

-- RPC baca.
grant execute on function public.rpc_ringkasan_dashboard(uuid) to authenticated;
grant execute on function public.rpc_portofolio_detail(uuid) to authenticated;
grant execute on function public.rpc_grafik_pertumbuhan(date, date, uuid) to authenticated;
grant execute on function public.rpc_perbandingan_broker(date, date) to authenticated;
grant execute on function public.rpc_realized_pl_periode(date, date, uuid) to authenticated;
grant execute on function public.rpc_validasi_transaksi(date, text, text, integer, numeric, uuid) to authenticated;
grant execute on function public.rpc_validasi_transfer(date, text, uuid, uuid, integer) to authenticated;
grant execute on function public.rpc_rekonsiliasi() to authenticated;
grant execute on function public.rpc_export_json() to authenticated;

-- RPC tulis.
grant execute on function public.rpc_input_harga_manual(text, date, numeric) to authenticated;
grant execute on function public.rpc_transaksi_simpan(
  uuid, date, text, text, uuid, integer, numeric, numeric,
  text, text, text, text, uuid, text
) to authenticated;
grant execute on function public.rpc_transaksi_hapus(uuid) to authenticated;
grant execute on function public.rpc_transfer_simpan(
  uuid, date, text, uuid, uuid, integer, numeric, text, text
) to authenticated;
grant execute on function public.rpc_transfer_hapus(uuid) to authenticated;
grant execute on function public.rpc_bangun_ulang_snapshot() to authenticated;
