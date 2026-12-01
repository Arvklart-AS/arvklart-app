-- Kjøres i måldatabasen rett før schema.sql (scripts/backup/restore-db.sh), i samme transaksjon.
--
-- Et nytt Supabase-prosjekt gir anon, authenticated og service_role alle rettigheter på nye tabeller, sekvenser og
-- funksjoner i public (default privileges for postgres). pg_dump skriver bare GRANT for det produksjonen har gitt
-- i tillegg til Postgres sin standard, aldri REVOKE for det et nytt prosjekt gir automatisk. Uten denne fila ville
-- en gjenoppretting åpnet de beskyttede kolonnene (protected_columns) og funksjonene som er stengt for klientene
-- (client_functions). Standardrettighetene settes tilbake slik produksjonen har dem av ALTER DEFAULT PRIVILEGES
-- sist i schema.sql. Gjenopprettingstesten (meta:column_grants, meta:function_grants) oppdager det om dette svikter.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
