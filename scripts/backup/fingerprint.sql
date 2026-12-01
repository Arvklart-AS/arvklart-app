-- Fingeravtrykk av databasen for sikkerhetskopien: antall rader og md5 per tabell, pluss tilgangsreglene.
-- Kjøres mot produksjonen før og etter dumpen og mot gjenopprettingen; scripts/backup/cli.mjs compare sammenligner.
-- Skriver én JSON-linje. Endrer ingenting: hjelpefunksjonen ligger i pg_temp, og transaksjonen rulles tilbake.
--
-- public: hele raden (t::text). auth og storage: bare id-ene, fordi en ny Supabase kan ha flere kolonner der enn
-- den gamle. meta: policyer, funksjoner (kilde), triggere og hvilke kolonner og funksjoner klientrollene har tilgang til,
-- så en gjenoppretting som mister rettigheter (protected_columns, client_functions), oppdages.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
begin isolation level repeatable read;

create function pg_temp.arvklart_fp(q text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute format('select jsonb_build_object(''rows'', count(*), ''md5'', coalesce(md5(string_agg(x, E''\n'' order by x)), '''')) from (%s) s(x)', q) into r;
  return r;
end $$;

select jsonb_object_agg(name, fp)::text from (
  select format('%s.%s', schemaname, tablename) as name,
         pg_temp.arvklart_fp(format('select %s from %I.%I t', case when schemaname = 'public' then 't::text' else 't.id::text' end, schemaname, tablename)) as fp
  from pg_tables
  where schemaname = 'public'
     or (schemaname, tablename) in (('auth', 'users'), ('auth', 'identities'), ('storage', 'buckets'), ('storage', 'objects'))
  union all
  select 'meta:policies', pg_temp.arvklart_fp($q$select concat_ws('|', schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check) from pg_policies where schemaname in ('public', 'storage')$q$)
  union all
  select 'meta:functions', pg_temp.arvklart_fp($q$select concat_ws('|', p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef, md5(p.prosrc), array_to_string(p.proconfig, ',')) from pg_proc p where p.pronamespace = 'public'::regnamespace$q$)
  union all
  select 'meta:triggers', pg_temp.arvklart_fp($q$select concat_ws('|', tgrelid::regclass, tgname, md5(pg_get_triggerdef(oid))) from pg_trigger where not tgisinternal and tgrelid::regclass::text not like 'auth.%' and tgrelid::regclass::text not like 'storage.%'$q$)
  union all
  select 'meta:column_grants', pg_temp.arvklart_fp($q$select concat_ws('|', grantee, table_name, column_name, privilege_type) from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated')$q$)
  union all
  select 'meta:function_grants', pg_temp.arvklart_fp($q$select concat_ws('|', r.rolname, p.proname, pg_get_function_identity_arguments(p.oid)) from pg_proc p cross join pg_roles r where p.pronamespace = 'public'::regnamespace and r.rolname in ('anon', 'authenticated') and has_function_privilege(r.oid, p.oid, 'EXECUTE')$q$)
  union all
  select 'meta:rls', pg_temp.arvklart_fp($q$select concat_ws('|', relname, relrowsecurity, relforcerowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'$q$)
) f;

rollback;
