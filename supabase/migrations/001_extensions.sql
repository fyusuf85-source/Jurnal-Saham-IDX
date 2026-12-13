-- ============================================================
-- 001_extensions.sql
-- Jurnal Saham IDX — Personal Edition
-- Spec v3.3 §4.3, §18.13.2
-- ============================================================

create extension if not exists pgcrypto;

-- Helper generik updated_at.
-- Trigger function berjalan sebagai invoker; search_path dikosongkan
-- agar tidak bergantung pada schema pencarian pemanggil.
create or replace function public.fn_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
