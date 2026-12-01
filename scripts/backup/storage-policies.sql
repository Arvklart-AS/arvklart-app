-- Lager SQL for policyene i skjemaet storage (tilgangen til bildene og dokumentene, fra migreringene våre).
-- Supabase CLI sin skjemadump tar ikke med storage, så uten disse ville en gjenoppretting mistet dem.
-- Kjøres mot produksjonen av run-backup.sh; resultatet lagres som db/storage.sql i kopien.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
-- Tom search_path: uttrykkene skrives med fulle navn (public.documents, public.is_demo_user()), fordi schema.sql
-- setter search_path til '' før storage.sql kjøres.
set search_path = '';
select coalesce(string_agg(format(
  'drop policy if exists %I on %I.%I;' || E'\n' || 'create policy %I on %I.%I as %s for %s to %s%s%s;',
  policyname, schemaname, tablename, policyname, schemaname, tablename, permissive, cmd,
  array_to_string(array(select case when r = 'public' then 'public' else quote_ident(r) end from pg_catalog.unnest(roles) r), ', '),
  case when qual is not null then format(' using (%s)', qual) else '' end,
  case when with_check is not null then format(' with check (%s)', with_check) else '' end
), E'\n' order by tablename, policyname), '-- ingen policyer i storage')
from pg_catalog.pg_policies where schemaname = 'storage';
