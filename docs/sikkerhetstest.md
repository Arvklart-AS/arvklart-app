# Sikkerhetstest før ekte bo

Tester, funn og rettinger for punktet «Må før ekte bo» i pilotprioriteringen (04.11.2026). Ekte data skal ikke brukes før testen er bestått: de automatiske testene er grønne, funnene er rettet eller akseptert, og sjekklisten nedenfor er gjennomgått manuelt.

## Hvordan testen kjøres

`npm run test:db` kjører testen (`test/db/security.mjs`) mot en lokal Postgres med alle migreringene og PostgREST i Docker. Testen bruker bare syntetiske data. Den gjør ingen kall mot produksjonen og endrer ingenting i Supabase. Testen kjører også i CI på hver PR.

**Oppsett:** to adskilte bo, A og B, med disse kontoene:

- Bo A: administrator, arving og et fjernet medlem. Medlemmet er fjernet med `remove_estate_member`, slik appen gjør det.
- Bo B: administrator og arving.
- En ikke-innlogget besøkende (`anon`).

Bo A har noe i alle tabellene: gjenstander, ønsker, kommentarer, dokumenter, oppgaver, kategorier, logg og filer i begge bøttene. Bo A har også lagrede beregninger: AI-vurdering og verdianslag, fordelingsverdi, et fordelingsforslag med øyeblikksbilde og et svar. Forslaget og svaret er laget mens det fjernede medlemmet fortsatt var med.

**Avtrykk:** hver angrepstest tar et avtrykk (md5) av alt som hører til bo A, også Storage-objektene. Avtrykket tas før og etter testen. Et kall som «lykkes» og stille endrer noe, blir dermed også fanget.

**Kontroll av testen:** testen er kjørt mot en database der hull var åpnet med vilje: alle kan lese `items`, og alle kan lese `estate-docs`. Da feilet 11 av testene. Testen fanger altså hull, den er ikke bare grønn.

| Område | Hva testes | Resultat |
|---|---|---|
| Lesing | B-admin, B-arving, fjernet medlem og anonym leser 18 tabeller i A (også betalingsordrene i `estate_orders`), med og uten filter og via innebygde koblinger. De prøver også å lese `ai_usage`, `founders`, `founder_audit_log` og `cleanup_runs` | Ingen tilgang |
| Lagrede beregninger | Øyeblikksbilde, svar, `distribution_status`, AI-vurdering, fordelingsverdi og verdiforslag i A. Det fjernede medlemmet prøver å svare på forslaget det står i | Ingen tilgang |
| Skriving (CRUD) | Opprette, endre og slette i alle tabellene i A. Flytte en gjenstand til et annet bo. Gjøre seg selv til administrator | Ingen endring i A |
| RPC | De 18 aktuelle RPC-ene appen kaller (unntatt `join_estate`, som testes for seg) og founder-funksjonene, med id-er fra A | Avvist, ingen endring |
| Arving i eget bo | Administratorhandlinger: arveliste, medlemmer, tildeling, verdier, disponering, kast og andres filer | Avvist |
| Storage | Laste ned eller signere (select), liste, laste opp, flytte og slette i begge bøttene i A, også med triksestier. Kontrollere at bøttene er private | Ingen tilgang |
| Invitasjon | Koden til A brukt av kontoer som ikke står på arvelisten, av anonym og med ugyldig kode. Forfalsket, utløpt og selvlaget `service_role`-JWT | Avvist |
| Fjernet medlem | Tilgang til boet, arvelisten, historikken, forslaget, filene og profilene etter fjerningen | Ingen tilgang, men se S2 |
| Symmetri | Brukerne i A mot bo B | Ingen tilgang |

Kjørt 02.12.2026: 24 tester bestått. Det er ingen lekkasje eller endring på tvers av bo. Testen fant to funn, S1 og S2. De står som `todo`, så de synes i testresultatet uten å stoppe CI.

## Funn

### S1 — En arving kan slette andres dokumenter i samme bo (middels)

`documents_update` lar alle medlemmer endre alle kolonnene på alle dokumentradene i boet, også `uploaded_by`, `file_path` og `estate_id`. Slettereglen for fila (`estate_docs_delete`) godtar den som står som opplaster.

En arving kan derfor gjøre dette:

1. Sette seg selv som opplaster av administratorens testament.
2. Slette fila.

Ingenting av dette logges. Det går ikke på tvers av bo: Postgres krever at raden også består select-policyen, og den krever medlemskap i mappens bo. Testen holder fast på at det fortsatt er slik.

**Forslag til retting (krever migrering, må koordineres):**

- La appen bare få oppdatere `folder` på `documents`. Det er den eneste kolonnen appen endrer (`DocumentVaultPage.jsx:105`). Det gjøres med `apply_update_grants('documents', …)`, og kolonnene legges inn i `protected_columns`.
- Bind `estate_docs_delete` til mappens bo: `d.estate_id = try_uuid((storage.foldername(name))[2])`. Da avhenger sikkerheten ikke av select-policyen alene.

### S2 — Et fjernet medlem kan bli med igjen med den samme koden (middels, krever produktavgjørelse)

`remove_estate_member` sletter medlemskapet. Arvingraden med e-posten står likevel igjen, og den er fortsatt koblet til kontoen. `join_estate` slipper inn alle som står på arvelisten med e-posten sin. Den som er fjernet, kommer derfor rett inn igjen med den gamle invitasjonslenken. Det hjelper heller ikke å bytte kode hvis lenken deles i familien.

**Spørsmål til teamet:** Hva skal fjerning bety for en som står på arvelisten?

Mulige løsninger:

- Fjerning merker arvingraden, for eksempel med `removed_at`, og `join_estate` avviser den. Administrator kan oppheve merket.
- Appen sier tydelig at administrator også må fjerne personen fra «Arvinger».

## Observasjoner (ikke sårbarheter, til vurdering)

- **O1:** Alle medlemmer kan endre tittel, beskrivelse og bilde på andres gjenstander i samme bo, og det logges ikke. Det virker tilsiktet, siden familien samarbeider om listen. Verdi, AI-vurdering, tildeling og kast er sperret av `guard_item_update`.
- **O2:** Signerte URL-er som ble laget før fjerningen, virker til de utløper: bilder i 1 time (`SIGN_SECONDS`), dokumenter i 10 minutter. Det er slik signerte URL-er virker, og testen dekker det ikke.
- **O3:** Det fjernede medlemmet står fortsatt som beslutningstaker i forslag som ble lagt frem før fjerningen. Medlemmet kan ikke svare (det er testet). Forslaget kan dermed bare fullføres på papir eller etter et nytt forslag. Dette henger sammen med S2.
- **O4:** Edge-funksjonene er bare gjennomgått i koden. `estimate-value` henter gjenstanden med brukerens egen innlogging, så RLS gjelder også der. `analyze-item` leser ingen lagrede data. Kvoten per bo (`claim_ai_call`) krever medlemskap.

## Begrensninger: dette dekker ikke testen

- **Supabase Storage-tjenesten:** Storage er etterlignet ved å kjøre de samme policyene i SQL med brukerens JWT, slik storage-api gjør. Selve tjenesten og endepunktet for signerte URL-er er ikke med.
- **Konfigurasjonen i prod:** bøttene, Auth-innstillingene, JWT-nøkkelen og om alle migreringene faktisk er kjørt i prod.
- **Frontend-ruter:** `/estate/<annet bo>` er ikke testet. Det er bare visning; dataene kommer gjennom de samme API-reglene som er testet her.

## Manuell sjekkliste (Supabase-dashbordet, ingen endringer)

- [ ] Storage → Buckets: `item-images` og `estate-docs` er **ikke** «Public». En offentlig bøtte gir fila på direkte URL uten RLS. Begge ble opprettet som offentlige i `supabase/legacy/`.
- [ ] Storage → Policies: policyene på `storage.objects` er de samme som i migreringene (`select policyname, qual from pg_policies where schemaname = 'storage'`).
- [ ] Database: `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where nspname = 'public' and relkind = 'r' and not relrowsecurity` gir ingen rader.
- [ ] Database: `schema_migrations` har alle migreringene i `supabase/migrations/`.
- [ ] Database: sjekken av funksjonsrettigheter fra `test/db/run.sh` er kjørt i SQL Editor (anon kan ikke kalle noe, og authenticated kan bare kalle det som står i `client_functions`).
- [ ] Auth: e-postbekreftelse er på. Det er viktig fordi `join_estate` stoler på e-posten i JWT-en. Uten bekreftelse kan hvem som helst registrere seg med en arvings e-post og bli med i boet.
- [ ] API: `service_role`-nøkkelen finnes bare i edge-funksjonene, aldri i frontend eller i Vercel-miljøet til appen.
- [ ] En røyktest i forhåndsvisningen med to nye testkontoer i hvert sitt bo: åpne den andres `/estate/<id>` og en kopiert bilde-URL. Begge skal gi tom side eller feil.

## Logg

| Dato | Hva | Resultat |
|---|---|---|
| 02.12.2026 | Automatisk test innført (`test/db/security.mjs`). Testen er kontrollert mot en database med hull åpnet med vilje | 24 bestått, S1 og S2 funnet |
