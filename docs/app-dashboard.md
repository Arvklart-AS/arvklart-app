# Appen som arbeidsverktøy — dashbord, sidemeny og fremdrift (forslag B)

Andre forslag til appens uttrykk, etter tilbakemeldingen på det første (`docs/app-lys.md`): paletten var riktig,
men appen lignet for mye på en landingsside. Forslag B bruker samme palett, men som et **funksjonelt dashbord**.

* **Forslag A** (lyse flater, stor serif, stort anbefalingskort) er bevart på grenen `baard/app-design-a`
  (commit `6020b01`), med sin egen beskyttede forhåndsvisning, så teamet kan sammenligne.
* **Forslag B** ligger på `baard/nettside-v4`. Den offentlige nettsiden er uendret mellom A og B.

Ingen endring i database, datamodell, fordelingslogikk, tilgang, roller, autentisering eller demoens innhold.

---

## 1. Designvalg

| Valg | Hvorfor |
|---|---|
| **Sidemeny på brede skjermer** (fra 1100 px, `EstateNav`) | Funksjonene ligger alltid på samme sted, på alle sidene i et bo. Lenkene bygges av `overviewGroups()`, den samme funksjonen som nedtrekksgruppene, så administrator, arving og demo ser nøyaktig de samme valgene begge steder. Valgt side har salvie flate, smaragd strek og halvfet tekst. |
| **Mobil: navigasjonen som før** | Oversikten med nedtrekksgruppene og «Tilbake»-lenkene. En bunnmeny ville tatt plassen sveipeknappene trenger på små telefoner (låst av `test/e2e/swipe.mjs`). |
| **Kompakt hode** | Bonavnet i serif (identitet), ingress, og fire nøkkeltall i én boks: gjenstander, fordelt, medlemmer og din rolle. |
| **«Neste steg» som en stripe** | Samme innhold og logikk som «Anbefalt nå» (`recommendation()`), men én linje høy i stedet for et kort som tok halve skjermen. Fortsatt smaragd, fortsatt én knapp. |
| **Serif bare på hovedoverskrifter** | `h1` (bonavnet, sidetitlene, gjenstandens navn) beholder Bodoni Moda. Seksjonsoverskrifter, kort, statistikk, navigasjon og knapper er i Karla, halvfet. 63 serif-overskrifter er lagt om; sidetitlene har én felles størrelse. |
| **Mindre luft** | Mindre avstand mellom seksjoner og lavere rader i nedtrekksgruppene. Brødtekst og trykkflater er ikke gjort mindre. |
| **Subtile salvie markeringer** | Valgt side i menyen, valgt visning (Bilder/Analyse), nummer og «ferdig»-status. Fylt smaragd er forbeholdt primærhandlinger og «Neste steg». |
| **Hvite dialoger med skygge** | Felles `Modal` i `UI.jsx`: naturhvit, myk skygge, grønnlig bakteppe. |
| **Logoen som maske** | Toppmenyen (og guidene og 404) brukte `ARVKLART Horizontal Negative.svg`: et innebygd rasterbilde med **svart bakgrunn** som gjøres gjennomsiktig med et SVG-filter. Det svikter i noen nettlesere og gir en svart boks. Nå brukes `logo-maske.png` som CSS-maske i tekstfargen, som headeren på nettsiden. |

## 2. Fremdriften («Hvor dere står»)

Første versjon av Andreas forslag (`design-forslag/2-fremdrift-ditt-bo.html`), nå i appen med **ekte data**. Stegene
er valgt etter brukerreisen i koden, ikke en tenkt modell:

| Steg | Hva statusen bygger på | Ferdig når |
|---|---|---|
| 1. Bo og familie | Arvingene på listen mot medlemmene (koblet konto eller samme e-post) | alle på listen har blitt med |
| 2. Registrer gjenstander | antall gjenstander | **aldri**: status «Løpende», fordi nye kan legges inn underveis |
| 3. Samle ønsker | `getUndecided()`: hvem som har svart på alt som ikke er tildelt (rådgivere er unntatt) | alle som skal ta stilling, har svart. Et manglende svar er aldri «ferdig» |
| 4. Fordel | tildelte gjenstander og vedtak på det ingen vil ha | hver gjenstand er tildelt eller har et vedtak |
| 5. Protokoll og godkjenning | tilstanden til siste forslag (`proposalStatus()`) | forslaget er godkjent av alle i Arvklart |

* **Ingen prosent og ingen samlet fremdrift.** Arbeidet har ingen kjent størrelse, og stegene kan gå parallelt og i
  flere runder (det står også i overskriften).
* **Status med tekst og symbol**, aldri bare farge: Ferdig (hake), Pågår (halv sirkel), Løpende (prikk), Ikke startet
  (stiplet).
* **Ukjent er ukjent.** Mens dataene lastes, eller hvis et kall feiler, vises ingen status for steget, i stedet for en
  gjetning.
* **Administrator og deltaker** ser de samme stegene. Deltakeren ser «Du mangler N» / «Du har svart på alt» på ønskene og
  «Administrator fordeler» på fordelingen. Lenken fra hvert steg går til siden der det kan gjøres noe.
* «Ferdig» kan bli «Pågår» igjen, for eksempel når en ny gjenstand legges inn etter at alt var fordelt. Det er riktig,
  ikke en feil.
* Godkjenning beskrives som «godkjent av alle i Arvklart», aldri som signert eller bindende.

**Data:** `proposalStatus()` i `src/lib/approval.js` bruker de samme to kallene som `proposalForMe()` (siste versjon og
`distribution_status`), men skiller mellom ingen, venter, godkjent og utdatert. Bare lesing. `progressSteps()` i
`src/lib/estateOverview.js` er ren logikk med 11 tester i `test/estate/fremdrift.test.js`.

**Navnet på steg 5** er «Protokoll og godkjenning», ikke «Dokumenter»: det er navnet på dokumentarkivet (testament, skjøter), og e2e fant at de to ble forvekslet.

**Begrensning:** «Bo og familie» viser hvem som *har blitt med*, ikke hvem som er invitert. Arvklart vet ikke om
invitasjonslenken er sendt (den sendes av et menneske). En arving uten konto kan likevel være med i fordelingen
(protokoll på papir), så «Pågår» der er ikke nødvendigvis et problem.

## 3. Feil funnet og rettet underveis

* **Sveipesiden mistet full høyde** da sidene i et bo ble lagt i rammen med sidemenyen: regelen
  `.app-shell:has(> .swipe-root)` traff ikke lenger. Regelen gjelder nå også gjennom rammen. `swipe.mjs`: 41/41.
* **En eksisterende testfil ble overskrevet** (`test/estate/progress.test.js`, 16 tester) da de nye testene ble lagt
  inn. Den er gjenopprettet, og de nye testene ligger i `test/estate/fremdrift.test.js`.

## 4. Testing

* `npm test`: 568/568 (557 + 11 nye for fremdriften). `npm run build`: OK.
* `npm run test:e2e`: se PR-en for siste kjøring.
* axe (WCAG 2.2 A/AA) i demospeilet: 20 appvisninger × administrator/deltaker × 1280/390 px = 80 kjøringer, 0 funn,
  ingen vannrett rulling, ingen JS-feil.
* Visuell kontroll i demospeilet: oversikten (administrator og deltaker, 1366×768, 1440×900 og 390 px), galleriet,
  gjenstandssiden, fordelingen, arvingene, sveiping (med og uten sidemeny) og løsningsmetodene.
