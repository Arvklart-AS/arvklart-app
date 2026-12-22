# Kjøring i produksjonen, desember 2026

Åtte migreringer som ikke er kjørt i produksjonen (lest 22.12.2026: siste registrerte er `20261130120100`).
Frontenden som bruker dem, er alt ute, så de nye panelene (testament, tidligere gaver, eierskap, svar for
andre) gir feil til migreringene er kjørt.

Skriptene er laget av `node scripts/kjoreskript.mjs` fra filene i `supabase/migrations/`. **Ikke rediger dem
for hånd**; endres en migrering, lag dem på nytt (`npm test` feiler ellers). Hvert skript er én transaksjon:

1. stopper hvis forrige migrering ikke er registrert, eller denne alt er det,
2. kjører migreringsfila uendret,
3. kontrollerer «Etter»-punktene fra `supabase/APPLIED.md` og at ingen forslag som venter, blir utdatert,
4. registrerer migreringen i `supabase_migrations.schema_migrations` med samme versjon og navn som fila.

Feiler noe, er ingenting endret. Testet 22.12.2026 mot en lokal database bygget som produksjonen
(alle migreringer til og med `20261130120100`): alle åtte gikk gjennom, feil rekkefølge og ny kjøring ble avvist.
Den lokale databasen er sammenlignet med produksjonen samme dag: alle 64 appfunksjoner i `public` hadde lik kode;
de tre som skilte seg ut (`cleanup_old_closed_estates`, `set_estate_closed_at`, `rls_auto_enable`), brukes ikke av migreringene.

## Før

- [ ] Personvernerklæringen med de nye opplysningene (testament, tidligere gaver, krav på eierskap, svar registrert
      for andre) er publisert (`PrivacyPage.jsx`, «Sist oppdatert» 22.12.2026), og founders har lest den.
- [ ] Vedlegg 1 med Hetzner er avgjort: dekket som i dag, eller ny avtale (vurderingen står i `docs/sikkerhetskopi.md`, punkt 3).
- [ ] Beslutningene i produktanalysen er tatt (`docs/produktanalyse-2026-12-18.md`).
- [ ] Nattens sikkerhetskopi gikk bra (`.github/workflows/backup.yml`), eller ta en ny dump rett før.
- [ ] Lesesjekk i SQL Editor (begge skal være 0; var 0 den 22.12.2026):

```sql
select
  (select count(*) from documents where split_part(file_path, '/', 2) <> estate_id::text) as dokumenter_utenfor_eget_bo,
  (select count(*) from distribution_versions where approved_at is null) as forslag_som_venter;
```

## Kjøring

Lim inn hele fila i SQL Editor, kjør, og se at siste rad sier `OK`. Én fil om gangen, i denne rekkefølgen:

- [ ] `01_20261202120000_member_removal_and_documents.sql` (sikkerhetsrettingen S1 og S2)
- [ ] `02_20261220120000_fordeling_sperrer.sql`
- [ ] `03_20261221120000_testamenterte_gjenstander.sql`
- [ ] `04_20261222120000_tidligere_gaver.sql`
- [ ] `05_20261223120000_omstridt_eierskap.sql`
- [ ] `06_20261224120000_ektefellens_rett.sql`
- [ ] `07_20261225120000_svar_for_andre.sql`
- [ ] `08_20261226120000_ektefelle_samboer.sql`

Sier et skript `Kontroll feilet`, `Feil rekkefølge` eller noe annet enn `OK`: stopp, ikke kjør neste, og si fra.
`Allerede kjørt` betyr at den var kjørt fra før; gå videre til neste. Tilbakerulling står i
`supabase/rollback/<migrering>.down.sql` og kjøres bare etter avtale.

## Etter

- [ ] **Advisors → Security** i dashbordet (advarslene om «RLS enabled, no policy» i `supabase/_LESMEG.md` er tilsiktet).
- [ ] Prøv testament, tidligere gave, krav på eierskap og svar for andre med en testkonto i et eget testbo, ikke i et ekte bo.
- [ ] Personer med den gamle relasjonen «Ektefelle / Partner» avklares på «Bo og familie» (3 den 22.12.2026):

```sql
select h.estate_id, h.name from heirs h where h.relationship = 'Ektefelle / Partner' order by h.estate_id;
```

- [ ] Rett «ikke kjørt i prod» / **nei** til dato i `supabase/APPLIED.md` og `CLAUDE.md` i en PR.
