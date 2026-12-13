-- ============================================================
-- 004_constraints.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §18.2.6 dan §18.3
--
-- Candidate key (user_id, id) + composite ownership FK.
-- Database baru: file ini adalah bagian permanen migration.
-- Database v3.2: jalankan setelah backup dan pemeriksaan data yatim.
-- ============================================================

-- ---------- Candidate keys ----------
alter table public.sekuritas
  add constraint uq_sekuritas_user_id_id unique (user_id, id);

alter table public.import_batches
  add constraint uq_import_user_id_id unique (user_id, id);

alter table public.rencana_trading
  add constraint uq_rencana_user_id_id unique (user_id, id);

alter table public.transaksi
  add constraint uq_transaksi_user_id_id unique (user_id, id);

alter table public.posisi_lots
  add constraint uq_posisi_lots_user_id_id unique (user_id, id);

alter table public.transfer_saham
  add constraint uq_transfer_user_id_id unique (user_id, id);

alter table public.dividen
  add constraint uq_dividen_user_id_id unique (user_id, id);

alter table public.aksi_korporasi
  add constraint uq_aksi_user_id_id unique (user_id, id);

-- ---------- Broker ownership: RESTRICT ----------
alter table public.arus_dana
  drop constraint if exists arus_dana_sekuritas_id_fkey;
alter table public.arus_dana
  add constraint arus_dana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.rencana_trading
  drop constraint if exists rencana_trading_sekuritas_id_fkey;
alter table public.rencana_trading
  add constraint rencana_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transaksi
  drop constraint if exists transaksi_sekuritas_id_fkey;
alter table public.transaksi
  add constraint transaksi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.dividen
  drop constraint if exists dividen_sekuritas_id_fkey;
alter table public.dividen
  add constraint dividen_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.posisi_lots
  drop constraint if exists posisi_lots_sekuritas_id_fkey;
alter table public.posisi_lots
  add constraint posisi_lots_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.posisi_saham
  drop constraint if exists posisi_saham_sekuritas_id_fkey;
alter table public.posisi_saham
  add constraint posisi_saham_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.snapshot_portofolio
  drop constraint if exists snapshot_portofolio_sekuritas_id_fkey;
alter table public.snapshot_portofolio
  add constraint snapshot_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.transfer_saham
  drop constraint if exists transfer_saham_sekuritas_asal_fkey;
alter table public.transfer_saham
  drop constraint if exists transfer_saham_sekuritas_tujuan_fkey;
alter table public.transfer_saham
  add constraint transfer_asal_owner_fk
  foreign key (user_id, sekuritas_asal)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.transfer_saham
  add constraint transfer_tujuan_owner_fk
  foreign key (user_id, sekuritas_tujuan)
  references public.sekuritas(user_id, id) on delete restrict;

-- ---------- Referensi lintas tabel milik user ----------
alter table public.transaksi
  drop constraint if exists transaksi_rencana_id_fkey;
alter table public.transaksi
  add constraint transaksi_rencana_owner_fk
  foreign key (user_id, rencana_id)
  references public.rencana_trading(user_id, id) on delete restrict;

alter table public.transaksi
  drop constraint if exists transaksi_import_batch_id_fkey;
alter table public.transaksi
  add constraint transaksi_import_owner_fk
  foreign key (user_id, import_batch_id)
  references public.import_batches(user_id, id) on delete restrict;

alter table public.posisi_lots
  drop constraint if exists posisi_lots_transaksi_beli_id_fkey;
alter table public.posisi_lots
  add constraint posisi_lots_trx_beli_owner_fk
  foreign key (user_id, transaksi_beli_id)
  references public.transaksi(user_id, id) on delete cascade;

-- ---------- Alokasi jual ----------
alter table public.jual_lot_allocations
  drop constraint if exists jual_lot_allocations_trx_jual_id_fkey;
alter table public.jual_lot_allocations
  drop constraint if exists jual_lot_allocations_lot_id_fkey;
alter table public.jual_lot_allocations
  add constraint jual_alloc_trx_owner_fk
  foreign key (user_id, trx_jual_id)
  references public.transaksi(user_id, id) on delete cascade;
alter table public.jual_lot_allocations
  add constraint jual_alloc_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;

-- ---------- Alokasi transfer ----------
alter table public.transfer_lot_allocations
  drop constraint if exists transfer_lot_allocations_transfer_id_fkey;
alter table public.transfer_lot_allocations
  drop constraint if exists transfer_lot_allocations_lot_asal_id_fkey;
alter table public.transfer_lot_allocations
  drop constraint if exists transfer_lot_allocations_lot_tujuan_id_fkey;
alter table public.transfer_lot_allocations
  add constraint transfer_alloc_trx_owner_fk
  foreign key (user_id, transfer_id)
  references public.transfer_saham(user_id, id) on delete cascade;
alter table public.transfer_lot_allocations
  add constraint transfer_alloc_asal_owner_fk
  foreign key (user_id, lot_asal_id)
  references public.posisi_lots(user_id, id) on delete cascade;
alter table public.transfer_lot_allocations
  add constraint transfer_alloc_tujuan_owner_fk
  foreign key (user_id, lot_tujuan_id)
  references public.posisi_lots(user_id, id) on delete cascade;

-- ---------- Split / kompensasi ----------
alter table public.aksi_korporasi_lot_allocations
  add constraint aksi_alloc_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.aksi_korporasi_lot_allocations
  add constraint aksi_alloc_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.aksi_korporasi_lot_allocations
  add constraint aksi_alloc_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;

alter table public.aksi_korporasi_kompensasi
  add constraint kompensasi_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.aksi_korporasi_kompensasi
  add constraint kompensasi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;

alter table public.realized_korporasi
  add constraint realized_korporasi_aksi_owner_fk
  foreign key (user_id, aksi_korporasi_id)
  references public.aksi_korporasi(user_id, id) on delete cascade;
alter table public.realized_korporasi
  add constraint realized_korporasi_sekuritas_owner_fk
  foreign key (user_id, sekuritas_id)
  references public.sekuritas(user_id, id) on delete restrict;
alter table public.realized_korporasi
  add constraint realized_korporasi_lot_owner_fk
  foreign key (user_id, lot_id)
  references public.posisi_lots(user_id, id) on delete cascade;

-- ---------- Index wajib (Spec v3.3 §4.9) ----------
create index idx_transaksi_user_tanggal
  on public.transaksi (user_id, tanggal desc, seq desc);

create index idx_transaksi_replay
  on public.transaksi (user_id, tanggal, seq);

create index idx_lots_fifo
  on public.posisi_lots
    (user_id, sekuritas_id, kode_saham, tanggal_beli, sumber_prioritas, sumber_seq)
  where lembar_sisa > 0;

create index idx_alloc_user_tanggal
  on public.jual_lot_allocations (user_id, tanggal_jual desc);

create index idx_alloc_lot
  on public.jual_lot_allocations (lot_id);

create index idx_transfer_user_tanggal
  on public.transfer_saham (user_id, tanggal desc);

create index idx_transfer_alloc
  on public.transfer_lot_allocations (transfer_id);

create index idx_arus_user_tanggal
  on public.arus_dana (user_id, sekuritas_id, tanggal desc);

create index idx_snapshot_user_tanggal
  on public.snapshot_portofolio (user_id, tanggal desc);

create index idx_harga_kode_tanggal
  on public.harga_harian (kode_saham, tanggal desc);

create index idx_harga_manual_user
  on public.harga_manual (user_id, kode_saham, tanggal desc);

create index idx_notifikasi_user_unread
  on public.notifikasi (user_id, dibaca, created_at desc);

create index idx_watchlist_user
  on public.watchlist (user_id, urutan);
