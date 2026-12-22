# Sikkerhetskopi og gjenoppretting

Rutinen for sikkerhetskopi av databasen og filene i Supabase Storage (bilder i `item-images`, dokumenter i `estate-docs`), og for gjenoppretting. Koden ligger i `scripts/backup/`, jobben i `.github/workflows/backup.yml`, testene i `test/scripts/backup/backup.test.js` og `test/db/run.sh`.

**Status:** **i drift fra 2026-12-02.** Jobben har kjørt hver natt siden, og hver kopi er gjenopprettet og kontrollert i jobben (se loggen). Gjenopprettingsøvelsen med begge nøklene er bestått 2026-12-08, og databehandleravtalen med Hetzner har vedlegg 1 fra samme dag. Ingenting av engangsoppsettet gjenstår.

## Mål

| | Mål | Hvordan |
|---|---|---|
| Datatap ved feil (RPO) | høyst 24 timer, for databasen og filene | én kopi hver natt (02:17 UTC) |
| Tid til tjenesten er oppe igjen (RTO) | 4 timer i et nytt Supabase-prosjekt | rutinen under, øvd hver måned (tiden måles) |
| Kopien er brukbar | hver kopi er gjenopprettet før den lagres | gjenopprettingstest i jobben (database), kontroll av lageret (filer), månedlig øvelse (alt) |
| Kopien er uavhengig av Supabase | ja | eget lager hos en annen leverandør i EU, egen kryptering |
| Slettede data forsvinner | etter 30 dager (+7 dager versjonering) | lagringstid i jobben og regel på bøtta |

## Tre lag

1. **Supabase sine daglige kopier** av databasen (Pro: 7 dager, i dashbordet under Database → Backups). Raskest når prosjektet finnes og hele databasen skal tilbake. **De dekker ikke filene i Storage**, og de forsvinner hvis prosjektet eller kontoen gjør det.
2. **Arvklarts egen kopi (denne rutinen):** databasen og alle filene, hver natt, kryptert, i en S3-bøtte hos en annen leverandør. Dekker tap av prosjektet, sletting ved en feil, løsepengevirus og feil i Supabase.
3. **Kontroll:** hver kopi gjenopprettes og sammenlignes automatisk, lageret kontrolleres hver natt, og en founder gjør en full gjenoppretting hver måned.

## Hva jobben gjør hver natt

`scripts/backup/run-backup.sh`, i GitHub Actions (miljøet `sikkerhetskopi`):

1. **Fingeravtrykk** av produksjonen (`scripts/backup/fingerprint.sql`): antall rader og md5 for hver tabell i `public`, id-ene i `auth.users`, `auth.identities`, `storage.buckets` og `storage.objects`, og md5 av policyer, funksjoner, triggere, RLS og hvilke kolonner og funksjoner `anon` og `authenticated` har tilgang til (`protected_columns`, `client_functions`). Tas før og etter dumpen.
2. **Dump** med Supabase CLI, slik Supabase anbefaler: `roles.sql`, `schema.sql` og `data.sql` (`--use-copy --data-only`, uten Supabases interne tabeller som ikke kan gjenopprettes: vektortabellene i `storage` og `vault.secrets`). I tillegg `storage.sql`: policyene på `storage.objects` (`scripts/backup/storage-policies.sql`), som skjemadumpen ikke tar med.
3. **Gjenopprettingstest:** en tom, lokal Supabase med samme Postgres-versjon startes i jobben, og dumpen legges inn der med `scripts/backup/restore-db.sh` i én transaksjon. Fingeravtrykket der må være likt produksjonen (før eller etter dumpen) for hver tabell og hvert regelsett. Hvis ikke, lagres ingenting og jobben feiler. Hvis produksjonen ble endret under dumpen, prøver jobben én gang til.
4. **Filene:** alle objekter i `storage.objects` (alle bøtter). Bare nye og endrede filer hentes (indeksen kjenner igjen filer på bøtte, navn, eTag og størrelse via HMAC, så navnene ikke står i klartekst). Innholdet lagres én gang per SHA-256, også når samme bilde ligger flere steder.
5. **Kryptering og forsegling:** alt krypteres med [age](https://age-encryption.org) til de offentlige nøklene i `BACKUP_AGE_RECIPIENTS` og legges i lageret. `SEALED.json` (sjekksummer og omfang) skrives sist. En kopi uten den er ufullstendig, regnes ikke med og slettes etter et døgn.
6. **Lagringstid:** kopier eldre enn `BACKUP_KEEP_DAYS` (30) slettes, men alltid ikke de tre nyeste. Filinnhold som ingen gjenværende kopi viser til, slettes.
7. **Kontroll:** den nye kopien og 25 tilfeldige filer lastes ned igjen og sammenlignes med sjekksummene. Kopien må være yngre enn 26 timer.
8. **Varsling:** feiler noe, åpner jobben en sak (issue) «Sikkerhetskopien feilet».
   - **Uteblir kjøringen** (GitHub utsetter eller dropper planlagte jobber; den har startet alt fra 03:12 til 11:33 UTC, og 8. desember ikke før om ettermiddagen), åpner **kveldssjekken** kl. 22 UTC en sak «Ingen ny sikkerhetskopi» når siste kopi er eldre enn 30 timer. Den leser bare oversikten i lageret, ikke innholdet. En uteblitt natt oppdages altså samme kveld, ikke med en gang. Det er valgt med vilje.
   - Kveldssjekken kjører også på GitHub. Slutter GitHub helt å kjøre planlagte jobber, varsler den ikke. Det dekker bare et ping til en overvåking utenfor GitHub (`BACKUP_HEARTBEAT_URL`, valgfri og ikke satt), som varsler når pinget uteblir.

Jobben har **ingen privatnøkkel**. Den kan lage og kontrollere kopier, men ikke lese dem. En lekket CI-hemmelighet eller lagernøkkel gir ikke tilgang til innholdet.

### Hva som ligger i lageret

```
snapshots/<2026-12-01T021703Z>/
  db/roles.sql.age  db/schema.sql.age  db/storage.sql.age  db/data.sql.age
  fingerprint.json.age   produksjonens og gjenopprettingens fingeravtrykk
  files.json.age         bøtte, navn, størrelse, type og SHA-256 for hver fil
  refs.json              bare SHA-256-er (til lagringstiden), ingen navn
  SEALED.json            sjekksummer, omfang, Postgres-versjon, lenke til kjøringen
blobs/<sha256>.age       filinnholdet, kryptert
index.json               HMAC → SHA-256 (hvilke filer som allerede er kopiert)
```

Utenfor krypteringen er det bare sjekksummer, størrelser, antall og tidspunkter. Navn og innhold er kryptert.

### Hva som ikke er med

- **Innstillinger i Supabase-dashbordet:** Auth (leaked password protection, Confirm email, Redirect URLs), e-postmalene (`supabase/e-postmaler/`) og bøttenes innstillinger. De står i `supabase/_LESMEG.md` og settes for hånd ved gjenoppretting.
- **Hemmelighetene til edge-funksjonene** (`ANTHROPIC_API_KEY`, `DEMO_PASSWORD`, Stripe-nøklene osv.). De ligger i passordhvelvet og legges inn på nytt.
- **Edge-funksjonene:** de deployes fra repoet.
- **Passord-hashene** er med (`auth.users`), så brukerne kan logge inn som før i et gjenopprettet prosjekt. JWT-hemmeligheten er ny, så alle må logge inn på nytt.

## Før første kjøring (engangsoppsett)

Gjort 2026-12-02 (vedlegg 1 i databehandleravtalen 2026-12-08). Punktene står igjen som oppskrift hvis lageret, prosjektet eller nøklene må settes opp på nytt.

1. **Nøkler (offline), bestemt 2026-12-01:** to age-nøkler. Ørjans nøkkel (`age-keygen -o arvklart-backup.key`) oppbevares i passordhvelvet. En papirnøkkel skrives ut og legges i safe/bankboks, og fila slettes. Bård har ikke egen nøkkel, men kan bruke papirnøkkelen. De offentlige nøklene (`age1…`) legges i variabelen `BACKUP_AGE_RECIPIENTS`. Uten minst én privat nøkkel kan ingen kopi leses. Prøv derfor begge nøklene i første øvelse. Begge nøklene er laget og står i variabelen (2026-12-02), og begge er prøvd i øvelsen 2026-12-08. Skal flere få nøkkel senere, legges den offentlige nøkkelen til i variabelen. Den gjelder bare nye kopier.
2. **Lager: Hetzner Object Storage** (valgt 2026-12-01), i et **eget Hetzner Cloud-prosjekt** som bare brukes til sikkerhetskopien. Hetzners S3-nøkler gjelder alle bøttene i prosjektet, så et eget prosjekt er måten å gi nøkkelen tilgang til bare denne bøtta på.
   - Bøtte: privat, i **Nürnberg (`nbg1`)**, valgt 2026-12-01 (Hetzner har også `fsn1` og `hel1`). Endepunktet er `https://nbg1.your-objectstorage.com`, og regionen er `nbg1`.
   - **Object lock** slås på når bøtta opprettes (kan ikke slås på senere, og slår også på versjonering). Standardregel: governance, 7 dager. Da kan ikke en lekket nøkkel slette kopiene for godt.
   - Livssyklusregel: slett **gamle versjoner etter 7 dager**. Kommandoene for denne og standardregelen for object lock står i «Hetzner: regler på bøtta» under. Begge ble satt 2026-12-02.
   - Jobben setter `AWS_REQUEST_CHECKSUM_CALCULATION`/`AWS_RESPONSE_CHECKSUM_VALIDATION=when_required`, fordi nyere `aws` CLI sender sjekksummer som ikke alle S3-kompatible lagre godtar. Gjør det samme når du kjører kommandoene selv.
3. **Databehandleravtale med Hetzner:** inngått 2026-12-01 og inngått på nytt 2026-12-08 med vedlegg 1 utfylt (DPA v1.2, TOM v1.3, underleverandører v1.3; PDF-en lagret utenfor repoet). Avtalen inngås og endres i kundekontoen (accounts.hetzner.com → DPA): en inngått avtale kan ikke endres, så det lages en ny og den gamle slettes. Behandling bare i EU (§ 3). Kryptering er kundens ansvar (vedlegg 2), og det er løst med age. Hetzner står i personvernerklæringen. Adressen i avtalen er Tertnesgrenden 13 (som Enhetsregisteret). Vedlegg 1 lister typene data (kontoopplysninger, IP-adresser og innloggingsdata, personene i boet, bilder og beskrivelser av gjenstander, fritekst, godkjenninger og fordelingslogg, opplastede dokumenter som kan inneholde særlige kategorier eller fødselsnummer, ordrer uten kortdata) og de registrerte (brukere, arvinger og andre i boet, også uten konto, representanter, avdøde og ansatte). Kommer det nye typer personopplysninger i appen, må vedlegget fornyes.
   **Vurdering 22.12.2026 (ikke juridisk gjennomgått, må avgjøres av founders):** migreringene `20261221`–`20261226` legger til testamenterte gjenstander, tidligere gaver, krav på eierskap (med ektefellens eller samboerens rett) og svar registrert for personer uten konto. Det meste dekkes av typene i dagens vedlegg 1 («personene i boet, også uten konto», «fritekst», «godkjenninger og fordelingslogg»). Det som ikke står uttrykkelig, er de økonomiske opplysningene i tidligere gaver (verdi og år for en gave til en navngitt person). Velg én av to: noter her at det er dekket av «personene i boet» og «fritekst», eller lag en ny avtale med denne typen lagt til i vedlegg 1 (accounts.hetzner.com → DPA; en inngått avtale kan ikke endres). Personvernerklæringen er oppdatert med de nye opplysningene samme dag.
4. **Database-URL:** Supabase → Connect → *Session pooler* (IPv4; GitHub har ikke IPv6), med postgres-brukeren og passordet. Tilkoblingen må være session pooler fordi fingeravtrykket bruker en midlertidig funksjon. Transaction pooler virker ikke. URL-en slutter på `:5432/postgres` (6543 er transaction pooler). Databasepassordet ble tilbakestilt 2026-12-02 for dette og ligger i passordhvelvet; ingenting annet i repoet bruker det (appen og edge-funksjonene bruker API-nøklene).
5. **GitHub → Settings → Environments → `sikkerhetskopi`:** begrens miljøet til `main`, og legg inn:

| Navn | Type | Innhold |
|---|---|---|
| `BACKUP_SUPABASE_DB_URL` | secret | Session pooler-URL med passord |
| `BACKUP_SUPABASE_URL` | secret | `https://<ref>.supabase.co` |
| `BACKUP_SUPABASE_SERVICE_ROLE_KEY` | secret | service role-nøkkelen (bare til å lese filene) |
| `BACKUP_INDEX_KEY` | secret | `openssl rand -hex 32` (legg også i passordhvelvet) |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | secret | nøkkelen til lageret |
| `BACKUP_HEARTBEAT_URL` | secret | valgfri: ping-adresse hos f.eks. Healthchecks.io. Bruk Cron `17 2 * * *` (UTC) med frist 12 timer, siden GitHub ofte er flere timer sent ute |
| `BACKUP_AGE_RECIPIENTS` | variabel | de offentlige age-nøklene, med mellomrom |
| `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION` | variabel | bøtta; `https://nbg1.your-objectstorage.com`; `nbg1` |
| `BACKUP_KEEP_DAYS` | variabel | valgfri, standard 30 |
| `BACKUP_DUMP_EXCLUDE` | variabel | `-x auth.custom_oauth_providers` (satt 2026-12-02). Produksjonens auth-skjema er nyere enn den lokale Supabase i jobben, så dataene i tabellen passer ikke inn i gjenopprettingstesten. Arvklart bruker bare e-post og passord, så tabellen har ingen data vi trenger. Flere tabeller legges til med mellomrom, bare Supabase-interne (se «Når kopien feiler») |
| `SUPABASE_CLI_VERSION` | variabel | lås til versjonen som er prøvd: `3.4.0` |

Alt i tabellen er lagt inn unntatt `BACKUP_HEARTBEAT_URL` (valgfri: kveldssjekken varsler om uteblitte kjøringer) og `BACKUP_KEEP_DAYS` (standard brukes). `SUPABASE_CLI_VERSION` må være en **variabel**: som secret leses den ikke, og jobben bruker da siste versjon.

6. **Første kjøring:** Actions → Sikkerhetskopi → *Run workflow*. Følg den, og gjør deretter en øvelse (under) med begge nøklene. Før resultatet i loggen nederst. Første kjøring var 2026-12-02, og øvelsen med begge nøklene ble gjort 2026-12-08 (se loggen).
7. **Personvernerklæringen og founder-tekstene:** gjort 2026-12-01. Hetzner står i listen over databehandlere, og lagringstiden står under «Lagringstid». Founder-panelet og slettedialogen sier 7 dager hos Supabase og inntil 37 dager hos Hetzner.

### Hetzner: regler på bøtta

Kjøres én gang etter at bøtta er opprettet, med nøklene fra Hetzner.

**`aws` CLI og sjekksummer:** i Codespace (2026-12-02) krasjet `put-object-lock-configuration` med `when_required` inne i `aws` CLI, før noe ble sendt til Hetzner (`argument of type 'NoneType' is not a container or iterable`). Skjer det, kjør kommandoen på nytt med `AWS_REQUEST_CHECKSUM_CALCULATION=when_supported`, eller med `--checksum-algorithm CRC32`. Kontroller alltid med `get-…` etterpå.

```bash
export AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… AWS_REGION=nbg1
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
E=https://nbg1.your-objectstorage.com; B=<bøttenavn>
aws --endpoint-url $E s3api put-object-lock-configuration --bucket $B --object-lock-configuration \
  '{"ObjectLockEnabled":"Enabled","Rule":{"DefaultRetention":{"Mode":"GOVERNANCE","Days":7}}}'
aws --endpoint-url $E s3api put-bucket-lifecycle-configuration --bucket $B --lifecycle-configuration \
  '{"Rules":[{"ID":"gamle-versjoner-7-dager","Status":"Enabled","Filter":{"Prefix":""},"NoncurrentVersionExpiration":{"NoncurrentDays":7},"Expiration":{"ExpiredObjectDeleteMarker":true}}]}'
aws --endpoint-url $E s3api get-bucket-lifecycle-configuration --bucket $B   # kontroll
aws --endpoint-url $E s3api get-bucket-versioning --bucket $B                # skal være Enabled
aws --endpoint-url $E s3api get-object-lock-configuration --bucket $B        # GOVERNANCE, 7 dager
```

## Gjenoppretting

Alle kommandoer kjøres fra roten av repoet. Lageret nås med de samme variablene som jobben bruker (`BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`). Verktøy: `node`, `age`, `psql` (17), `aws`, Supabase CLI og Docker. Arbeidsmapper med gjenopprettede data inneholder personopplysninger. Bruk en kryptert disk, og slett mappene når du er ferdig.

```bash
node scripts/backup/cli.mjs status                     # siste kopi og hvor gammel den er
node scripts/backup/cli.mjs restore --id latest --identity ~/arvklart-backup.key --dir ./gjenoppretting
#   → db/roles.sql, db/schema.sql, db/data.sql, files/<bøtte>/<navn>, files.json, SEALED.json
#   Alt kontrolleres mot SHA-256 (kryptert og ukryptert). --no-files henter bare databasen.
```

### A. Feil i data, prosjektet finnes (f.eks. noe er slettet eller overskrevet ved en feil)

1. Stopp kilden til feilen (deploy tilbake, slå av funksjonen).
2. Gjelder det hele databasen og ligger tidspunktet innenfor 7 dager, bruk Supabase sin kopi (Database → Backups). Den skriver over alt, også det som er riktig etterpå.
3. Gjelder det noen rader eller ett bo: hent vår kopi (`restore --no-files`). Gjenopprett den i en tom, lokal Supabase (`supabase init` og `supabase start` i en tom mappe, deretter `restore-db.sh` mot `postgresql://postgres:postgres@127.0.0.1:54322/postgres`). Kopier de aktuelle radene tilbake med SQL i én transaksjon. Ta en ny dump av produksjonen først.
4. Kjør slettingene på nytt (punkt E).

### B. Filer er slettet eller ødelagt

`restore` henter alle filene i kopien. Last opp de som mangler med Storage-API-et, eller hele kopien med `upload` (eksisterende filer skrives over med samme innhold):

```bash
TARGET_SERVICE_ROLE_KEY=… node scripts/backup/cli.mjs upload --dir ./gjenoppretting --target https://<ref>.supabase.co --confirm <ref>
TARGET_SERVICE_ROLE_KEY=… node scripts/backup/cli.mjs check-files --dir ./gjenoppretting --target https://<ref>.supabase.co
```

`--confirm` må være prosjektets ref. Da kan ikke produksjonen skrives til ved en feiltakelse.

### C. Prosjektet er borte (nytt Supabase-prosjekt)

1. Opprett et nytt prosjekt i EU (samme Postgres-versjon som `postgresMajor` i `SEALED.json`), på Pro.
2. Hent kopien: `restore --id latest`.
3. Gjenopprett databasen i én transaksjon. Bruk alltid skriptet, ikke Supabases fremgangsmåte alene (se «Felle» under):
   ```bash
   bash scripts/backup/restore-db.sh "<session pooler-URL til det nye prosjektet>" gjenoppretting/db
   ```
4. Kontroller: `psql "<url>" -X -q -f scripts/backup/fingerprint.sql | tail -n 1 > ny.json`, og `node scripts/backup/cli.mjs compare ny.json <før> <etter>` (før/etter fra `gjenoppretting/fingerprint.json`, som i `drill.sh`).
5. Filene: `upload` og `check-files` (punkt B).
6. Bøttene er private og har riktige navn fra `storage.buckets`. Kontroller at de ikke er offentlige.
7. Edge-funksjonene og hemmelighetene: `supabase/_LESMEG.md` → «Edge-funksjoner» (samme flagg for `verify_jwt`).
8. Dashbordet: «Innstillinger i dashbordet» og e-postmalene i `supabase/_LESMEG.md`.
9. Vercel: `VITE_SUPABASE_URL` og `VITE_SUPABASE_ANON_KEY`, og ny utrulling. CSP-en i `vercel.json` (Supabase-domenet, også `wss://`) må få den nye adressen.
10. Stripe: webhook-adressen til `stripe-webhook` i det nye prosjektet, og ny `STRIPE_WEBHOOK_SECRET`.
11. Demoen: `DEMO_USER_ID` er uendret (id-ene er med). Prøv «Prøv demo».
12. Kjør slettingene på nytt (punkt E) **før** tjenesten åpnes. Kjør så røyktesten (`smoke.yml`) og `scripts/check-seo.mjs --production`.
13. Oppdater `BACKUP_SUPABASE_*` i GitHub til det nye prosjektet.

### Felle: rettighetene i et nytt prosjekt

Gjenopprettingstesten fant to feil i Supabases egen fremgangsmåte (roller, skjema, data) for denne databasen:

- **Rettighetene ble for vide.** Et nytt prosjekt gir `anon` og `authenticated` alle rettigheter på nye tabeller og funksjoner. pg_dump legger til det produksjonen har gitt, men tar aldri bort noe. Etter en slik gjenoppretting kunne klientene endret beskyttede kolonner (`protected_columns`) og kalt funksjoner som er stengt for dem (`client_functions`). `pre-restore.sql` slår av de automatiske rettighetene før skjemaet legges inn.
- **Policyene på filene manglet.** De seks policyene på `storage.objects` er ikke med i skjemadumpen. De ligger i `storage.sql`.

`restore-db.sh` gjør begge deler. Kontroller alltid med fingeravtrykket etterpå (punkt 4).

### D. Lageret er borte eller ødelagt

Kopiene er bare et tillegg til produksjonen. Opprett en ny bøtte, oppdater variablene og kjør jobben for hånd. Den første kjøringen henter alle filene på nytt.

### E. Slettinger etter kopien (GDPR)

En gjenoppretting tar tilbake data som ble slettet etter at kopien ble tatt.

- **Founder-slettinger:** står i `founder_audit_log` i den gamle databasen, hvis den finnes. Kjør alle `delete_estate`/`delete_user` med `status = 'ok'` etter tidspunktet for kopien på nytt (`docs/sletting-av-bo.md`).
- **Kontoer som kunden slettet selv:** logges ikke med id (personvern). Finnes den gamle databasen, sammenlign `auth.users` i den og i gjenopprettingen. Kontoer som bare finnes i gjenopprettingen og er opprettet før kopien, er slettet etterpå og slettes igjen. Er den gamle databasen borte, kan det ikke avgjøres. Vinduet er høyst ett døgn. Si det i svaret til kunder som har bedt om sletting i det vinduet.

## Gjenopprettingsøvelse (hver måned)

Jobben åpner en sak den 1. hver måned. En founder kjører på egen maskin, på en kryptert disk (krever Docker, Supabase CLI, `age`, `psql` 17 og `aws`; på Mac: `brew install age awscli postgresql@17` og `brew install --cask docker`, og `/opt/homebrew/opt/postgresql@17/bin` i `PATH`):

```bash
BACKUP_S3_BUCKET=… BACKUP_S3_ENDPOINT=… AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… AWS_REGION=… \
  bash scripts/backup/drill.sh ~/arvklart-backup.key            # eller en eldre kopi: … key 2026-11-14T021703Z
```

Øvelsen henter og dekrypterer kopien og kontrollerer alt mot SHA-256. Deretter gjenoppretter den databasen i en tom, lokal Supabase og sammenligner fingeravtrykket med produksjonens fra den natten. Til slutt laster den alle filene opp til den lokale Storage og henter dem ned igjen for å sammenligne innholdet. Arbeidsmappa slettes etterpå. Annenhver måned brukes en kopi som er minst 14 dager gammel, og én gang i året en full øvelse med et nytt Supabase-prosjekt (punkt C) og den utskrevne nøkkelen.

### Logg

| Dato | Kopi | Hvem | Resultat | Tid | Merknad |
|---|---|---|---|---|---|
| 2026-12-08 | 2026-12-07T113414Z | Ørjan (med Claude Code) | bestått med begge nøklene. Ørjans nøkkel (`age1rn2jtj…`): full øvelse med `drill.sh`, fingeravtrykket likt for 34 tabeller og regelsett, 28 tabeller, 1 356 rader, 308 filer lastet opp og kontrollert (0 avvik). Papirnøkkelen (`age1ynlka2…`): databasen dekryptert og kontrollert mot SHA-256 (`restore --no-files`) | 7 min (til lokal Supabase) | første øvelse mot produksjonen, på Mac med FileVault. Fant at `sed -i` i `supabase-cli.sh` stoppet øvelsen på Mac (rettet). Papirnøkkelen er linja `AGE-SECRET-KEY-1…` på utskriften, ikke den offentlige nøkkelen |
| 2026-12-02 | 2026-12-02T093926Z | jobben (første kjøring i produksjon) | bestått: gjenopprettingstesten i jobben, 28 tabeller, 1 356 rader, 308 filer (919 MB), 25 filer kontrollert | ca. 8 min | ikke en øvelse med nøklene. Første forsøk feilet i gjenopprettingstesten på `auth.custom_oauth_providers`, løst med `BACKUP_DUMP_EXCLUDE`. Nettene 3.–7. desember også grønne (bare nye filer hentes) |
| 2026-12-01 | (testmiljø) | Claude Code | bestått: to netter (natt 2 hentet bare den nye fila) og øvelsen mot en lokal Supabase (CLI 3.4.0, Postgres 17) med alle migreringene, demoboet og filer i begge bøttene | < 1 min | utviklingstest, ikke produksjon. De første kjøringene fant tre feil som er rettet: interne tabeller som ikke kan gjenopprettes, for vide rettigheter og manglende policyer på filene (se «Felle») |

## Når kopien feiler

Saken «Sikkerhetskopien feilet» lenker til kjøringen. Forrige kopi er uendret. Vanlige årsaker:

- **Gjenopprettingstesten feiler med AVVIK:** dumpen gjenoppretter ikke alt. Les avviket: hvilken tabell eller hvilket regelsett. Ofte har Supabase endret noe i `auth`/`storage`. Legg til unntak i `BACKUP_DUMP_EXCLUDE` (`-x skjema.tabell`) bare for tabeller som ikke er våre data.
- **`permission denied` under gjenopprettingen:** en ny intern Supabase-tabell. Samme løsning som over.
- **`column "…" of relation "…" does not exist`** i en `auth`- eller `storage`-tabell: produksjonen har en nyere versjon av Supabase enn den lokale i jobben. Samme løsning som over (slik `auth.custom_oauth_providers` ble lagt til 2026-12-02), eller prøv en nyere `SUPABASE_CLI_VERSION`. Gjelder det en tabell i `public`, er det våre data: ikke utelat den, men finn ut hvorfor.
- **Tilkobling:** passordet er byttet, eller URL-en er ikke session pooler.
- **Mange filer kunne ikke hentes:** service role-nøkkelen er byttet, eller Storage er nede.
- **Ny Supabase CLI** med andre flagg: lås `SUPABASE_CLI_VERSION` til siste versjon som virket.

Lukk saken når en ny kjøring er grønn. Har jobben feilet i mer enn to døgn, ta en manuell kopi (kjør jobben for hånd, eller `run-backup.sh` lokalt med `BACKUP_LOCAL_DIR`).

**Saken «Ingen ny sikkerhetskopi»** kommer fra kveldssjekken: det har ikke kommet noen kopi dette døgnet. Se under Actions → Sikkerhetskopi om nattens kjøring er startet. Står den i kø eller mangler, start den for hånd (*Run workflow*). Viser utskriften i saken en feil i stedet for alderen på kopien, kunne lageret ikke leses (nøkkelen til lageret er byttet, eller Hetzner er nede). Lukk saken når det er kommet en ny kopi.

## Tester

- `npm test` (`test/scripts/backup/backup.test.js`): hele veien med ekte age-kryptering, et lokalt lager og et simulert Storage. Testen dekker:
  - Ingenting i lageret er lesbart uten nøkkelen.
  - Bare endringer hentes, og en fil som forsvinner under kopieringen, regnes ikke som feil.
  - Gjenopprettingen gir de samme filene.
  - Endret innhold i lageret oppdages.
  - Opplasting krever bekreftelse.
  - Lagringstiden sletter riktige kopier og filer.
  - Ufullstendige kopier ryddes.
- `npm run test:db`: dump og gjenoppretting av testdatabasen i en ny Postgres. Fingeravtrykket skal være likt, og det skal oppdage en manglende rad, en tapt kolonnerettighet og en endret policy.
- `backup.yml` er selve testen mot produksjonen: hver kopi gjenopprettes før den lagres.
