# Databasetester

Kjører alle SQL-filene i `supabase/` mot en lokal Postgres + PostgREST i Docker (`npm run test:db`).

- `run.sh` – starter databasen, kjører oppsett og migreringer, og alle testene
- `supabase_stub.sql` – minimal etterligning av Supabase (roller, `auth.uid()`, storage, testbrukere)
- `live_extras.sql` – policyer som bare fantes i den live databasen (skal fjernes av en migrering)
- `rls.sql` – tilgangsreglene testet som ulike brukere
- `queries.mjs` – appens spørringer mot PostgREST
- `cleanup.mjs` – slettingen av avsluttede bo mot ekte database
- `security.mjs` – sikkerhetstesten med to adskilte bo (se `docs/sikkerhetstest.md`)
