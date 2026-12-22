# Produkt-, UX-, funksjons- og risikoanalyse (18.12.2026)

Analysen gjelder arvklart.no, veiviseren, demoen og appen, målt mot produktmålet: oversikt over innbo og løsøre, individuelle ønsker, håndtering av uenighet og dokumentasjon av det familien blir enige om. Økonomisk verdi, affeksjonsverdi og opplevd rettferdighet holdes adskilt. Kravlistene A–G ligger til grunn.

Grunnlaget er koden på `main` (227d712), migreringene og lovteksten på Lovdata:
- **Arveloven** (LOV-2019-06-14-21, sist endret ved LOV-2023-06-16-59): §§ 75, 104–107, 113–114, 119–120 og 180.
- **Gamle arveloven** (LOV-1972-03-03-5) §§ 38–41. Etter § 180 gjelder de for gaver gitt før 2021.

Lovtolkningen er en lesning av lovteksten, ikke juridisk rådgivning.

## 0. Status: hva er rettet, og hva venter

**Rettet i appen** (grenen `claude/focused-archimedes-mg4zo3`, uten endringer i databasen):

| Funn | Hva er gjort |
|---|---|
| 1 | Protokollen og «Godkjenning og avslutting» skiller «alle har sagt nei takk» (`unwanted.undecided`) fra «ingen har meldt ønske ennå» (`unanswered`). Et øyeblikksbilde lagrer ikke nei takk, så det får alltid den nøytrale teksten. Filteret heter nå «Ingen ønsker ennå» (nøkkelen `ingen-vil-ha` er beholdt). |
| 2 (appen) | «Tildel alle som bare én ønsker» krever en ekstra bekreftelse når noen på listen ikke er med i boet. «Fordel» viser hvem det gjelder, og protokollen nevner dem. |
| 6 (appen) | Manuell tildeling krever et ekstra trykk når flere ønsker gjenstanden, og når administrator tildeler til seg selv. Protokollen viser metoden per gjenstand, antall loddtrekninger og om mottakeren tildelte selv (`assignmentNotes`). «Rettferdig» er fjernet fra metabeskrivelsen og runde-teksten. |
| 7 | Avvik fra arveandeler vises bare når andelene er bekreftet; like andeler antas aldri. Bekreftelsen advarer om felleseie og §§ 113–114 når listen har en ektefelle eller partner. Uten bekreftede andeler sier protokollen også at innbo ikke er hele arveoppgjøret. |

**Overlevert til veiviser-økten:** funn 4 og 5 og kravene under E. Den økten eier `public/arveveiviser/`, `GuidePage.jsx` og testene for veiviseren.

**Databasesperrene** (`supabase/migrations/20261220120000_fordeling_sperrer.sql`, egen PR, ikke kjørt i produksjon): tildelinger med varsler må bekreftes (`"confirmed": true`) og varslene logges; personer på listen uten konto krever «Vi har snakket med …» for alle metoder; én loddtrekning per ønskeliste; disponering bare når alle har sagt nei takk. Svar registrert på vegne av personer uten konto er bygget for seg (under).

**Venter (krever migrering eller produktvalg):**
- **Funn 2, svar på vegne av andre, er bygget** (migreringen `20261225120000_svar_for_andre.sql`, ikke kjørt i prod). Administrator, eller en bekreftet representant (fullmakt/verge), kan registrere «vil ha» (med valgfri begrunnelse) eller «nei takk» for en person på listen som ikke er med i boet, på gjenstandssiden («Svar for dem som ikke er med»). Svaret gjelder som personens eget i alle metodene (loddtrekning, runder, jevn fordeling, «bare én ønsker», «Ingen vil ha»), og det står «registrert av X» ved svaret, i historikken og i protokollen. Varselet «Vi har snakket med …» gjelder bare personer som ikke har et registrert svar på gjenstanden. Blir personen med senere, står svarene til hen endrer dem; svarer hen selv, erstattes det registrerte svaret. Det som gjenstår: ingen kontrollerer at administrator faktisk har snakket med personen (det er dokumentasjon, ikke bevis), og en person med konto som ikke har svart, kan ikke få svaret registrert av andre.
- **Funn 3, kjennetegn på gjenstanden.** Forslag til skjema: `items.hold_reason` (null | `bequeathed` | `prior_gift` | `ownership_disputed` | `spouse_right` | `on_hold`), `items.hold_note` (tekst) og `items.hold_heir_id` (testamentert til eller gitt til). Kolonnene skal være beskyttet (`protected_columns`) og settes med en RPC som logger. Gjenstander med kjennetegn holdes utenfor metodene og godkjenningen til de er avklart, og står for seg i protokollen.
  - **Testamentert er bygget** (migreringen `20261221120000_testamenterte_gjenstander.sql`, ikke kjørt i prod). Det ble egne kolonner (`bequest_heir_id`, `bequest_name`, `bequest_note`) i stedet for én felles `hold_reason`. Grunnen er at et testament har en mottaker som også kan stå utenfor listen, og at «på vent» og «omstridt» trenger en annen tilstand: de skal avklares, mens testamentet er avklart. En testamentert gjenstand fordeles ikke, regnes ikke med i summene og står for seg i protokollen. Alle fire delene er bygget.
  - **Tidligere gaver er bygget** (migreringen `20261222120000_tidligere_gaver.sql`, ikke kjørt i prod) som en egen liste i boet (`prior_gifts`), ikke som et kjennetegn på gjenstanden: gavene etter § 75 og gml. § 38 er gitt bort mens arvelateren levde og står ikke i innboet. Alle medlemmer kan registrere, og gavene trekkes aldri fra. En gjenstand i boet som noen sier de alt har fått, hører til omstridt eierskap.
  - **Omstridt eierskap er bygget** (migreringen `20261223120000_omstridt_eierskap.sql`, ikke kjørt i prod) som en egen tabell (`ownership_claims`) og en speilet tilstand på gjenstanden (`items.ownership_status`: på vent eller hører ikke til boet). Alle medlemmer kan melde krav, også på vegne av andre; avklaringen foreslås av den som meldte kravet eller administrator, og gjelder først når en annen beslutningstaker bekrefter den (ikke den som foreslo, ikke den som gjør krav). En gjenstand på vent fordeles ikke og er ikke avklart, uten å blokkere resten. «Verdi omstridt» er ikke en del av dette; den hører til verdiforslagene (punkt 5 under).
  - **Ektefellens rett er bygget** (migreringen `20261224120000_ektefellens_rett.sql`, ikke kjørt i prod) som en type krav (`kind = 'spouse_right'`) på samme løp som eierskap: på vent, forslag, bekreftelse fra en annen beslutningstaker enn ektefellen. Godtas det, tildeles gjenstanden ektefellen og regnes med i ektefellens sum (overtakelse mot oppgjør, §§ 113–115), i stedet for å gå ut av boet. Arvklart vurderer ikke vilkårene («åpenbart urimelig», «særlige grunner», felles bolig). Ektefelle og samboer er skilt fra `20261226120000_ektefelle_samboer.sql` (ikke kjørt i prod): relasjonen kan være «Ektefelle / registrert partner» (arveloven §§ 113–114) eller «Samboer» (husstandsfellesskapsloven § 2, «når særlige grunner taler for det», med vilkårene i § 1), og forklaringen, valget på gjenstandssiden, oversikten, protokollen og historikken nevner riktig lov. Den eldre verdien «Ektefelle / Partner» står uendret, vises som «Ektefelle eller samboer – ikke avklart», og administrator velger på «Bo og familie». Veiviseren lagrer fortsatt den eldre verdien (`public/arveveiviser/report.js`), så bo fra veiviseren må avklares der.
- **P1 og P2 under:** «Usikker» og hjertegjenstander, åpne verdiforslag med dato og kilde, plassering og oppbevarer, gjennomføringsstatus, skjult første runde, spørsmål om uskifte, og en setning om affeksjonsverdi på forsiden.

---

## 1. Sammendrag: de sju viktigste funnene
| # | Funn | Alvor | Bevis |
|---|---|---|---|
| 1 | **Protokollen skriver «ingen ønsker den» om gjenstander ingen har svart på.** Dette bryter jeres egen regel om at manglende svar aldri betyr nei takk, og det står i dokumentet familien signerer. | **Kritisk** | `src/lib/fordeling/distributionSummary.js` (`unwanted = open.filter(i => !i.interests?.length)`, ser ikke på `item_passes`), `distributionPdf.js:84`; filteret «Ingen vil ha» blander også ubesvart med nei (HowItWorks-teksten sier det rett ut) |
| 2 | **Arvinger uten konto teller ikke med når det sjekkes om alle har svart.** En gjenstand kan regnes som «avklart» og tildeles med «Tildel det bare én ønsker» selv om en arving som ikke er med, aldri er spurt. Representanter (fullmakt eller verge) kan godkjenne, men ikke registrere ønsker. | **Høy** | `item_pending_members()` (`20261023_settled_assignment_checks.sql:29–43`) og `decidingMembers` i `src/lib/bo/estateProgress.js` ser bare på `estate_members` |
| 3 | **Testament, tidligere gaver, omstridt eierskap og gjenlevende ektefelles fortrinnsrett finnes ikke i modellen.** Alle gjenstander går gjennom samme løp: ønske → metode → tildeling. En gjenstand som er testamentert bort, kan bli trukket ut ved loddtrekning. | **Høy** | `items` har ingen slike felter; § 104 siste ledd, §§ 113–114 |
| 4 | **Veiviseren sier feil om forskudd på arv.** Den sier at gaver «normalt trekkes fra», mens § 75 krever at det var satt som betingelse. Den sier heller ingenting om de gamle reglene for gaver gitt før 2021. | **Høy** (juridisk feil) | `public/arveveiviser/sections.js:112`; spørsmålene og ordlisten sier det motsatte (`questions.js:464`, `rules.js:275`) |
| 5 | **Veiviseren gjør loddtrekning til første trinn ved uenighet og nevner ikke de lovbestemte løsningene:** § 104 (overta eller kreve salg), §§ 105–106 (avtalt verdi og skiftetakst), § 107 (oppgjør) og §§ 113–114 (ektefellens rett). | **Høy** | `sections.js:121` |
| 6 | **Administrator har myndighet i verktøyet, men ikke i loven.** Administrator setter verdiene alene, velger og gjennomfører metoden, kan trekke lodd på nytt så mange ganger hen vil, og kan tildele omstridte gjenstander manuelt, også til seg selv. Godkjenningsrunden fanger dette opp til slutt, men protokollen viser verken metoden eller hvor mange trekninger som ble gjort. | **Høy** | `assign_items` med `manual` har ingen sperre for omstridte gjenstander; `draw_lot` tillater nye trekninger; `distributionPdf.js` nevner ikke metode; § 120 |
| 7 | **Sammenligningen med arveandeler går ut fra like andeler** («en lik andel») og regner ikke med felleseie eller ektefelle. Prosentene fra veiviseren gjelder netto arv, ikke andelen av innboet. | **Høy** | `distributionSummary.js` (`1 / shareBase`), `HeirsPage.jsx` («Ellers deles det likt»); §§ 109, 113 |

Tillitsmodellen på serversiden er derimot sterk: RLS, beskyttede kolonner, RPC-er, logg og versjonerte godkjenninger. Svakhetene sitter i **hva som modelleres** og **hva som sies**, ikke i tilgangskontrollen.

---

## 2. Hva loven betyr for produktet (verifisert mot Lovdata)
| Bestemmelse | Innhold (kort) | Konsekvens for Arvklart |
|---|---|---|
| **§ 75** Avkorting | En ytelse til en livsarving avkortes bare hvis det **var satt som betingelse**. Betingelsen *bør* være skriftlig og kjent for de andre livsarvingene. Avkortingen regnes etter verdien da ytelsen ble mottatt, og mottakeren betaler ikke tilbake det som går ut over arven. Den gjelder bare mellom livsarvingene, ikke ektefellens eller samboerens arv. | Veiviseren tar regnestykket riktig (`rules.js:267–277`), men faseteksten er feil (funn 4). Appen kan ikke merke at en gjenstand er gitt i gave tidligere. |
| **§ 180** Overgangsregler | Kapittel 9, der § 75 står, gjelder bare gaver gitt etter 01.01.2021. Ved dødsfall før 2021 gjelder den gamle loven fullt ut. | For gaver gitt **før 2021** gjelder gml. § 38: en *monaleg* gave avkortes også når «det blir godtgjort at avkorting vil vere i samsvar med føresetnadene til arvelataren». Gml. § 40 sier verdien da gaven ble gitt, med mindre det er «openbert urimeleg». De fleste gaver i et dødsbo i dag er gitt før 2021. Veiviseren skiller bare på dødsdato (`facts.js:12`), ikke på når gaven ble gitt. |
| **§ 104** Overtakelse og salg | En arving kan overta en eiendel hvis ingen motsetter seg det. Ved uenighet kan hen overta den hvis gode grunner taler for det og de andre ikke har rimelig grunn til å motsette seg det. **Hver arving kan kreve salg** av det som ikke overtas. Ved offentlig skifte kan retten beslutte salg, også bare blant arvingene. Reglene gjelder bare hvis ikke testamentet sier noe annet. | Lov har ingen loddtrekning. Loddtrekning og runder er gyldige bare som **avtale** (§ 120). At retten kan beslutte salg, er en sterk grunn til å bli enige, og den bør stå i veiviseren. «Ingen vil ha → selges» henger sammen med salgsretten. |
| **§ 105** Verdsettelse | Eiendelen overtas til verdien arvingene **er enige om**. De kan avtale hvordan den skal verdsettes, og om verdsettelsen er *veiledende eller bindende*. Verdien regnes fra tidspunktet det ble bestemt hvem som overtar. | Dette er det rettslige grunnlaget for «fordelingsverdi». I dag setter administrator den alene. Familien bør kunne registrere en **avtale om hvordan verdiene settes**. |
| **§ 106** Skiftetakst | Blir arvingene ikke enige, kan verdien fastsettes ved skiftetakst i tingretten (som utgangspunkt omsetningsverdien). Ved privat skifte betaler den som ber om skiftetakst, kostnadene på forskudd. | Dette er løsningen når familien er uenig om verdien, og den nevnes ikke noe sted. |
| **§ 107** Oppgjør | Den som overtar mer enn sin arv, **betaler det overskytende til boet**. | Utjevningen i appen («jevne ut») bør vise at oppgjøret går via boet og gjelder hele arven, ikke bare innboet. |
| **§§ 113–114** Ektefelle og samboer | Gjenlevende ektefelle har rett til å overta **løsøre i den felles boligen**, både i felleseie og (med noen forbehold) i særeie, med mindre det er åpenbart urimelig. Samboer etter husstandsfellesskapsloven § 2. | Hvis det finnes en gjenlevende ektefelle, er barnas likestilte ønskerunde ofte feil utgangspunkt. Relasjonen «Ektefelle / Partner» blander ektefelle og samboer, som har ulike rettigheter. |
| **§ 119** Privat skifte | Bokstav d: eiendelene skal sikres og forsikres. i: avklare overtakelse eller salg. j: forslag til fordeling og et dokument som **undertegnes av arvingene**. k: eiendelene overføres. l: oversikt over inn- og utbetalinger. | Protokollen og papirsigneringen dekker j godt. Plassering og oppbevarer (d), utlevering (k) og salgssum (l) mangler. |
| **§ 120** Krav om enighet | Beslutninger krever **enighet**. Arvingene kan gi én eller noen myndighet til å ta bindende beslutninger. Unntak gjelder for legatarer med en liten, avgrenset ytelse og for arvinger med ukjent adresse eller som **ikke svarer**. | Administratorrollen er ingen slik fullmakt. Den bør enten registreres som en uttrykkelig fullmakt eller beskrives som bare teknisk tilgang. Unntaket for arvinger som ikke svarer, må **ikke** bygges inn automatisk. Det bør forklares, med råd om juridisk hjelp. |

---

## 3. Kravmatrise A–G
✅ oppfylt · ◐ delvis · ✗ mangler

**A. Registrering og verdsettelse**
| Krav | Status | Merknad |
|---|---|---|
| Navn, bilder, beskrivelse, kategori | ✅ | Godt løst, også med KI som foreslår og brukeren som bestemmer |
| Plassering og hvem som oppbevarer | ✗ | Ingen felter (§ 119 d) |
| Arvingene kan foreslå verdi | ◐ | Bare når et anslag finnes (eller KI-tallet er holdt tilbake). Én stemme per person, kan ikke endres, uten dato, kilde eller begrunnelse (`vote_item_value`) |
| Anslått og avtalt verdi skilt | ✅ | `estimated_value` er skilt fra `agreed_value` og `agreed_value_source` |
| Ukjent er ikke 0 kr | ✅ | Gjennomført både i appen og i databasen |
| Kilde, dato og endringer dokumentert | ◐ | `agreed_value_set` logges med forrige verdi. Endringer i `estimated_value` og verdiforslag logges ikke; `estimated_value` er en tekstkolonne |
| Uenighet om verdi vises og håndteres | ◐ | Forslagene vises i kursiv. Det finnes ingen status for «verdi omstridt» og ingen vei til takst eller skiftetakst |
| KI- og adminverdi er ikke bindende takst | ✅ | «Veiledende», «Foreslått» til godkjenning, `valueAdvice` holder tilbake tall for dyre kategorier |
| Tidligere gaver, omstridt eierskap, testamentert | ✅ | Testamentert (`20261221120000`), tidligere gaver (`20261222120000`) og omstridt eierskap (`20261223120000`) er bygget, ikke i prod (funn 3) |

**B. Affeksjonsverdi og ønsker**
| Krav | Status | Merknad |
|---|---|---|
| Like muligheter for alle arvinger | ✗/◐ | Like for dem med konto. Arvinger uten konto har ingen stemme (funn 2) |
| Ja, nei, usikker og ubesvart er forskjellige | ◐ | Ja, nei og ubesvart finnes. «Usikker» finnes ikke |
| Hvor viktig gjenstanden er / et begrenset antall favoritter | ✗ | Finnes ikke (se anbefaling P1-4) |
| Frivillig begrunnelse | ✅ | Valgfri, med utkast som tas vare på |
| Affeksjonsverdi individuelt | ✅ | Bare som fritekst per ønske; ingen felles «verdi» |
| Påvirker ikke økonomisk verdi eller rett | ✅ | Holdt adskilt |
| Ønsker private til runden er ferdig | ✗ (et valg) | Alt er synlig med en gang. Bevisst valg («Snakk sammen først»), men det gir flokkatferd og strategiske ønsker |
| Brukeren forstår hvem som ser begrunnelsen | ✅ | «De andre i boet kan se dette.» / «Alle i boet ser … med navnet ditt» |

**C. Uenighet**
| Krav | Status | Merknad |
|---|---|---|
| Kategorier etter antall interesserte | ✅ | Ettertraktede, én interessent, ingen |
| Ubesvart er ikke «nei» | ◐ | Riktig i fordelingslogikken, **feil i protokollen og i filteret «Ingen vil ha»** (funn 1), og arvinger uten konto er ikke med (funn 2) |
| Tydelig status for uavklart | ✅ | «Venter», «ikke avklart – omfattes ikke av godkjenningen» |
| Endre ønsker og diskutere | ✅ | «Trekk ønsket mitt» og angre, kommentarer |
| Sette omstridt eierskap eller verdi på vent | ◐ | Eierskap kan settes på vent (`20261223120000`, ikke i prod); verdi kan ikke |
| Uenighet blokkerer ikke resten | ✅ | Godkjenningen gjelder bare det som er avklart |
| Ingen automatisk tildeling uten myndighet | ◐ | Det skjer aldri automatisk, men administrator kan tildele alene (funn 6). «Tildel det bare én ønsker» er gruppetildeling, og det er rimelig når alle har svart |
| Frivillig enighet dokumenteres | ◐ | Godkjenningen dokumenteres. Avtalen om **metode** og **verdier** dokumenteres ikke |
| Endring etter enighet gir ny avklaring | ✅ | Tilstandsavtrykk; forslaget blir utdatert |

**D. Økonomisk fordeling**
| Krav | Status | Merknad |
|---|---|---|
| Verdi per arving | ✅ | Sum per person |
| Antall og verdi hver for seg | ◐ | Sum og «ukjent»-antall vises. Kontroller at antall gjenstander vises tydelig per arving i protokollen |
| Avtalte verdier brukes konsekvent | ✅ | `itemValue` brukes i både summer og PDF |
| Avvik fra relevante andeler | ◐ | Avvik vises, men mot like andeler som standard (funn 7) |
| Antar ikke like andeler | ✗ | Sammenligningen går ut fra like andeler med mindre noe annet er bekreftet |
| Innbo er ikke hele oppgjøret | ◐ | Svaret i spørsmål og svar og «er ikke en beregning av arveandeler» på HowItWorks er gode. Protokollen sier det ikke uttrykkelig |
| Utjevning er et forslag | ✅ | «Beslutningsstøtte, ikke en juridisk fasit» |
| Gaver trekkes ikke fra automatisk | ✅ i appen (finnes ikke) / ◐ i veiviseren (funn 4) | |
| Historikken er konsistent | ✅ | Øyeblikksbilder og uforanderlige versjoner |

**E. Veiviseren**
| Tema | Status | Merknad |
|---|---|---|
| Affeksjonsverdi, markedsverdi og avtalt verdi | ◐ | «Ikke den følelsesmessige verdien» står der. **Avtalt verdi** (§ 105) mangler |
| Kartlegge innbo | ◐ | Generell kartlegging av eiendeler. Ingen råd om å sikre, fotografere, finne plassering, gaver eller lån |
| Ta med alle arvingene | ✅ | Regelen «unreachable» og arvingsberegningen |
| Flere ønsker det samme | ◐ | Loddtrekning, runder og jevn fordeling, men uten § 104 og uten at de bygger på avtale |
| Ingen ønsker | ✗ | Salg, gave og kasting omtales ikke i fasene; § 104 annet ledd (krav om salg) mangler |
| Prioritering og tur | ◐ | Nevnt kort |
| Uenighet om verdi | ✗ | Takstmann nevnes, men ikke avtale om verdsettelse (§ 105) eller **skiftetakst** (§ 106) |
| Tidligere gaver og testament | ◐/✗ | Regnestykket er riktig, faseteksten feil, gaver før 2021 mangler. Testament som gir en bestemt gjenstand til noen, mangler |
| Når søke juridisk hjelp eller mekling | ◐ | Tingretten og advokat nevnes. «Intern mekling» er vagt, uten konkrete alternativer, og § 120 om fullmakt mangler |
| Affeksjonsverdi er ikke markedsverdi | ◐ | Én setning |

**F. Dokumentasjon og tillit**
| Krav | Status | Merknad |
|---|---|---|
| Hvem registrerte, endret og foreslo | ◐ | Hvem som la inn og tildelinger logges. Endringer i gjenstandsfelter og estimat logges ikke |
| Ønske, forslag, bekreftelse og beslutning er ulike | ✅ | «Forslag, tildeling og godkjenning er tre ting» |
| Hva brukeren faktisk bekrefter | ◐ | «Gjelder denne versjonen; det som ikke er avklart, omfattes ikke.» Det står ikke om godkjenningen omfatter verdiene og en eventuell utjevning (§ 107) |
| Tildelt, hentet, solgt, gitt bort, uavklart | ◐ | Tildelt og planlagt disponering finnes. Det finnes ingen status for at noe er **gjennomført** (hentet, solgt for X kr, levert) |
| Rapporten samsvarer med beslutningene | ✗ | Funn 1 (feilmerking), og protokollen viser ikke metode eller nye trekninger |
| Roller håndheves på serveren | ✅ | Sterkt: RLS, `protected_columns`, `client_functions`, `test:db` |
| Ingen påstand om at det er bindende eller ikke bindende | ✅ | «Registrert … uten BankID … ikke en BankID-signering»; ingen påstand om gyldighet |

**G. Forsiden og offentlig innhold**
| Krav | Status | Merknad |
|---|---|---|
| Gjenstander kan bety mer enn kronebeløpet | ◐ | Bare antydet (overskriftene «mormors servise»). Det sies ikke uttrykkelig |
| Oversikt, dialog og dokumentasjon | ✅ | «Se hvem som ønsker hva, og dokumenter fordelingen dere blir enige om» |
| Ingen løfter om rettferdighet eller konfliktfrihet | ✗/◐ | **Metabeskrivelsen** sier «rettferdig måte» (`src/seo/pages.js:19`, også på engelsk «fair way»), og runde-teksten i appen sier «Slik blir det rettferdig for alle» (`ConflictPage.jsx:408`) |
| Ikke en erstatning for advokat eller offentlig skifte | ✅ | Spørsmål og svar: «avgjør ikke arverett og erstatter ikke juridisk rådgivning» |
| Veiviseren og demoen viser hvordan produktet fungerer | ◐ | Ikke verifisert i nettleser. Demoen viser administratorens perspektiv (Mona); arvingens side og godkjenning med flere parter kan ikke prøves |

---

## 4. Andre risikoer (middels og lav)
- **Det finnes bare to svar per gjenstand («Vil ha» og «Nei takk»).** Loddtrekning likestiller «kunne vært hyggelig» med «det eneste jeg vil ha», og det er der opplevd urettferdighet oppstår. Runder fanger delvis opp prioritet; loddtrekning gjør det ikke.
- **Å trekke lodd på nytt gir mulighet for manipulasjon.** Trekningen logges, men bare i historikken. Det er siste trekning som gjelder.
- **Rolleregistreringen er skjør.** Rådgivere kjennes igjen ved at e-posten står på en arving med relasjonen «Bobestyrer», «Advokat» eller «Rådgiver». Én skrivefeil, og rådgiveren regnes som arving, eller omvendt.
- **Uskifte sjekkes ikke** før et bo kjøpes eller opprettes. Sitter gjenlevende i uskifte, er en fordeling blant barna for tidlig, og gaver fra uskifteboet er begrenset (§ 23).
- **Admin-myndighet bekreftes ikke.** Spørsmålet «Gjelder andelene innbo og løsøre?» legger en juridisk vurdering hos administrator, uten at hen får vite noe om felleseie eller § 113.
- **Ønskene er synlige med en gang.** Arvingene kan ankre seg på hverandres ønsker, føle sosialt press eller la være å ønske noe for å unngå konflikt. Sensitive begrunnelser er synlige med navn; det sies tydelig fra, men det finnes ikke noe privat alternativ (f.eks. bare til administrator eller en mekler).
- **Demoen viser én side av saken.** Besøkende ser bare administratorens rolle.

## 5. Styrker å bevare
Adskillelsen av fordelingsverdi og KI-anslag; null er ikke 0 kr; KI-tall holdes tilbake for kunst, smykker og sølv; «Snakk sammen først» med mulighet til å trekke ønsket; at manglende svar ikke regnes som nei i fordelingslogikken; logg som ingen kan endre; versjonerte godkjenninger med tilstandsavtrykk og utdateringsregler; papirsignering når digital godkjenning ikke er mulig; nøktern og ærlig språkbruk om BankID og representasjon; tilgangskontroll i databasen med tester.

---

## 6. Anbefalinger, prioritert (ikke implementert)
**P0: rett det som gir feil dokumentasjon eller feil juridisk informasjon**
1. Protokollen og oversikten skal skille «alle har sagt nei takk» fra «ikke alle har svart». `summarizeDistribution` må få `passes` og medlemmene, slik `estateProgress.js` har. Gi filteret «Ingen vil ha» et nytt navn eller del det i to.
2. Arvinger uten konto: enten skal administrator eller en bekreftet representant kunne registrere svar for dem (merket «registrert av X for Y»), eller så skal ingen gjenstand regnes som avklart før alle arvinger med `receives_items` har svart eller er uttrykkelig unntatt. Gjelder både databasen og klienten.
3. Veiviseren: rett `sections.js:112`. Legg inn regelen for gaver før og etter 2021 (§ 180, gml. § 38). Kvalitetssikre «eller senere i et testament» (`questions.js:464`).
4. Veiviseren: legg til §§ 104–107 (overta, kreve salg, avtalt verdi, skiftetakst, oppgjør via boet) og §§ 113–114 (ektefelle og samboer). Beskriv loddtrekning og runder som noe familien må **avtale**, ikke som rettslige trinn.
5. Fjern «rettferdig» fra metabeskrivelsen og runde-teksten.

**P1: modellen og tilliten**
1. Egne kjennetegn på gjenstanden: *testamentert til …*, *gitt i gave tidligere*, *eierskap omstridt*, *ektefellens fortrinnsrett*, *på vent*. Gjenstander med slike kjennetegn holdes utenfor metodene og godkjenningen til de er avklart.
2. «Avtale om framgangsmåte»: før en metode eller administratorens verdier brukes, bekrefter beslutningstakerne metoden og om verdiene er veiledende eller bindende (§§ 105, 120). Protokollen viser metoden per gjenstand og antall trekninger.
3. Manuell tildeling av en omstridt gjenstand, og tildeling til administrator selv, krever ekstra bekreftelse og merkes i protokollen.
4. Ønsker: legg til «Usikker» og én styrkegrad, f.eks. «betyr mye» eller en kvote på 3–5 hjertegjenstander. Mitt råd er kvoten: den er enkel, den tvinger frem prioritering, og den kan bestemme rekkefølgen i rundene. En fullstendig rangering frarådes fordi den blir for tung for brukerne.
5. Verdiforslag: åpne for alle gjenstander (ikke bare dem som har et anslag), med dato, valgfri kilde og begrunnelse, og mulighet til å endre. Logg endringer i `estimated_value`. Legg til tilstanden «verdi omstridt» med lenke til takst eller skiftetakst.
6. Andeler: vis aldri «lik andel» som standard. Vis heller «ingen andeler bekreftet – avvik vises ikke», og varsle om felleseie og ektefelle når relasjonen er ektefelle. Skill «Ektefelle» fra «Samboer». *(Gjort: andelene i PR-en for funn 7, skillet i `20261226120000`.)*
7. Godkjenningsteksten skal si hva som godkjennes: mottakere, verdier og om utjevning skal skje via boet (§ 107). Protokollen skal si at innbo ikke er hele oppgjøret.

**P2: praktisk gjennomføring**
1. Plassering og oppbevarer per gjenstand.
2. Gjennomføringsstatus etter godkjenning: hentet eller levert, solgt (beløp), gitt bort, kastet (§ 119 k–l).
3. Valgfri skjult første runde: ønskene vises først når alle har svart eller runden lukkes. Mitt råd er at administrator velger dette per bo, med skjult runde som standard i bo med tre eller flere arvinger. Dette er et produktvalg dere bør teste på brukere før dere bestemmer dere.
4. Spør om uskifte og skifteform før kjøpet eller når boet opprettes.
5. Forsiden: én setning om at gjenstander kan bety noe annet enn kronebeløpet, og at Arvklart holder verdi og betydning adskilt.

## 7. Begrensninger
- Analysen bygger på koden og migreringene, ikke på en gjennomgang i nettleser av prod eller demo, og ikke på databasen i produksjon (migreringen `20261120170000` står som ikke kjørt; kjøringsstatusen for de andre er ikke sjekket).
- Om `set_dispositions` krever at alle har sagt nei før salg, gave eller kasting kan settes, er ikke sjekket.
- Lovtolkningen er min lesning av lovteksten, ikke juridisk rådgivning. Punktene om gaver før 2021, og om et testament i ettertid kan bestemme avkorting, bør kvalitetssikres av en jurist før veiviserens tekst endres.
