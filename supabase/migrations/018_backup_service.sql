-- ============================================================
-- 018_backup_service.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §8.5 Backup, §12.5 Backup & Recovery
--
-- Export backup JSON lengkap untuk service_role (backup terjadwal).
-- Isi sama dengan rpc_export_json(), tetapi user ditentukan lewat
-- parameter p_user karena cron/script tidak memiliki auth.uid().
-- Hanya service_role yang boleh mengeksekusi.
-- ============================================================

create or replace function public.fn_export_json_service(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_user is null then jsonb_build_object(
      'ok', false,
      'error_code', 'FORBIDDEN',
      'message', 'Sesi tidak valid. Silakan login ulang.'
    )
    else jsonb_build_object(
      'schema_version', '3.3',
      'exported_at', to_char(
        now() at time zone 'Asia/Jakarta',
        'YYYY-MM-DD"T"HH24:MI:SS"+07:00"'
      ),
      'tables', jsonb_build_object(
        'profiles', coalesce((
          select jsonb_agg(to_jsonb(p) order by p.created_at)
          from public.profiles p
          where p.user_id = p_user
        ), '[]'::jsonb),
        'saham', coalesce((
          select jsonb_agg(to_jsonb(s) order by s.kode)
          from public.saham s
        ), '[]'::jsonb),
        'sekuritas', coalesce((
          select jsonb_agg(to_jsonb(s) order by s.created_at, s.id)
          from public.sekuritas s
          where s.user_id = p_user
        ), '[]'::jsonb),
        'import_batches', coalesce((
          select jsonb_agg(to_jsonb(b) order by b.created_at, b.id)
          from public.import_batches b
          where b.user_id = p_user
        ), '[]'::jsonb),
        'rencana_trading', coalesce((
          select jsonb_agg(to_jsonb(r) order by r.created_at, r.id)
          from public.rencana_trading r
          where r.user_id = p_user
        ), '[]'::jsonb),
        'transaksi', coalesce((
          select jsonb_agg(to_jsonb(t) order by t.seq)
          from public.transaksi t
          where t.user_id = p_user
        ), '[]'::jsonb),
        'arus_dana', coalesce((
          select jsonb_agg(to_jsonb(a) order by a.created_at, a.id)
          from public.arus_dana a
          where a.user_id = p_user
        ), '[]'::jsonb),
        'dividen', coalesce((
          select jsonb_agg(to_jsonb(d) order by d.seq)
          from public.dividen d
          where d.user_id = p_user
        ), '[]'::jsonb),
        'aksi_korporasi', coalesce((
          select jsonb_agg(to_jsonb(k) order by k.seq)
          from public.aksi_korporasi k
          where k.user_id = p_user
        ), '[]'::jsonb),
        'aksi_korporasi_kompensasi', coalesce((
          select jsonb_agg(to_jsonb(k) order by k.created_at, k.id)
          from public.aksi_korporasi_kompensasi k
          where k.user_id = p_user
        ), '[]'::jsonb),
        'transfer_saham', coalesce((
          select jsonb_agg(to_jsonb(t) order by t.seq)
          from public.transfer_saham t
          where t.user_id = p_user
        ), '[]'::jsonb),
        'watchlist', coalesce((
          select jsonb_agg(to_jsonb(w) order by w.urutan, w.kode_saham)
          from public.watchlist w
          where w.user_id = p_user
        ), '[]'::jsonb),
        'harga_manual', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.kode_saham, h.tanggal)
          from public.harga_manual h
          where h.user_id = p_user
        ), '[]'::jsonb),
        'harga_harian', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.kode_saham, h.tanggal)
          from public.harga_harian h
        ), '[]'::jsonb),
        'benchmark_ihsg', coalesce((
          select jsonb_agg(to_jsonb(b) order by b.tanggal)
          from public.benchmark_ihsg b
        ), '[]'::jsonb),
        'hari_bursa', coalesce((
          select jsonb_agg(to_jsonb(h) order by h.tanggal)
          from public.hari_bursa h
        ), '[]'::jsonb),
        'notifikasi', coalesce((
          select jsonb_agg(to_jsonb(n) order by n.created_at, n.id)
          from public.notifikasi n
          where n.user_id = p_user
        ), '[]'::jsonb),
        'reminder_dismissed', coalesce((
          select jsonb_agg(to_jsonb(r) order by r.tanggal, r.id)
          from public.reminder_dismissed r
          where r.user_id = p_user
        ), '[]'::jsonb),
        'log_perubahan', coalesce((
          select jsonb_agg(to_jsonb(l) order by l.created_at, l.id)
          from public.log_perubahan l
          where l.user_id = p_user
        ), '[]'::jsonb),
        'catatan', 'posisi_lots, alokasi lot, realized_korporasi, posisi_saham, dan snapshot_portofolio tidak diexport; dibangun ulang saat restore.'
      )
    )
  end;
$$;
revoke all on function public.fn_export_json_service(uuid)
  from public, anon, authenticated;
grant execute on function public.fn_export_json_service(uuid)
  to service_role;
