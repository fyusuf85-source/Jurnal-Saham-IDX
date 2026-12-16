-- ============================================================
-- 019_service_role_grants.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §12.5 Backup & Recovery, §18.8 Grant/revoke
--
-- Grant eksplisit untuk service_role (backup, health check,
-- verifikasi restore). Sebagian project Supabase Cloud tidak
-- mewariskan default privilege service_role di schema public,
-- sehingga PostgREST menolak akses tabel langsung dengan 42501
-- meskipun JWT ber-role service_role.
--
-- Hanya menambah hak untuk service_role; anon/authenticated tidak
-- berubah. Idempoten dan aman dijalankan ulang.
-- ============================================================

grant usage on schema public to service_role;

grant select, insert, update, delete
  on all tables in schema public
  to service_role;
grant usage, select
  on all sequences in schema public
  to service_role;
grant execute
  on all functions in schema public
  to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
alter default privileges in schema public
  grant execute on functions to service_role;
