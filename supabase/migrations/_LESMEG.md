# Migreringer

Endringene i databasen etter det opprinnelige oppsettet (`../legacy/`), i navnerekkefølge. Filnavn:
`YYYYMMDDHHMMSS_beskrivende_navn.sql` (eldre filer har `YYYYMMDD_`).

- Kjøres for hånd og registreres i `schema_migrations`; hva som er kjørt i produksjonen, står i `../APPLIED.md`.
- Aldri `supabase db push` mot produksjonen før historikken er reparert.
- Test med `npm run test:db`. Tilbakerulling står i `../rollback/`.
- En migrering som er kjørt, endres ikke. Rettelser kommer i en ny migrering.

Reglene for RLS, kolonne- og funksjonsrettigheter står i CLAUDE.md.
