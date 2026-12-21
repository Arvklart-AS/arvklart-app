# Arveveiviseren: kildekontroll desember 2026

Dette dokumentet viser hva som er kontrollert, og mot hvilken kilde. Det gjelder den juridiske rettelsen av veiviseren (`public/arveveiviser/`) 18.12.2026. Rettelsen tar inn det som kunne brukes fra PR #63 (tekst) og PR #64 (sikkerhetsstopp).

**Dette er ikke en juridisk godkjenning.** Kontrollen er gjort med AI og bygger på ordlyden i primærkildene. Der svaret krever tolkning som ordlyden ikke gir, stopper eller avgrenser veiviseren svaret i stedet for å gjette. Siden påstår ikke at innholdet er faglig gjennomgått. Dokumentet er laget slik at en jurist raskt kan kontrollere hvert punkt: punkt, paragraf, ordrett sitat og status.

**Status:**
- **Avklart:** ordlyden sier det teksten eller beregningen sier.
- **Stoppet:** veiviseren beregner ikke, fordi svaret avhenger av noe den ikke kan vurdere.
- **Avgrenset:** veiviseren viser et spenn eller et varsel i stedet for ett tall.
- **Åpent:** ikke kontrollert mot primærkilde.

## Kilder som er lest i fulltekst (18.12.2026)

| Kilde | Hvor |
|---|---|
| Arveloven (LOV-2019-06-14-21), konsolidert, sist endret ved LOV-2023-06-16-59 | lovdata.no/lov/2019-06-14-21 |
| Arveloven 1972 (LOV-1972-03-03-5), §§ 29 og 38–42 | lovdata.no/lov/1972-03-03-5 |
| Endringsloven LOV-2023-06-16-59, del III (overgangsregel) | lovdata.no/lov/2023-06-16-59 |
| Ekteskapsloven §§ 58 og 59 | lovdata.no/lov/1991-07-04-47 |
| Husstandsfellesskapsloven §§ 1 og 2 | lovdata.no/lov/1991-07-04-45 |
| Gravplassloven § 9 | lovdata.no/lov/1996-06-07-32 |
| Avtaleloven § 21 (fullmakt etter fullmaktsgiverens død) | lovdata.no/lov/1918-05-31-4 |
| HR-2025-1182-A (forskudd, overgangsregelen) | domstol.no |
| Domstolene: «Eksempler på utregning av arv», «Hva arver du?», «Hvem er arvinger?», gebyrsiden for 2026 | domstol.no |
| Skatteetaten: «Slik påvirkes din skatt som etterlatt», dødsbo og forhåndsfastsetting | skatteetaten.no |
| NAV: grunnbeløpet (136 549 kr fra 1.5.2026) | nav.no |

**Ikke lest:** forarbeidene (Prop. 107 L (2017–2018) og NOU 2014: 1). regjeringen.no svarer 403 til forespørsler herfra, og sperren er ikke forsøkt omgått.

## A. Beregningen kontrollert mot Domstolenes regneeksempler

`test/arveveiviser/domstol-eksempler.test.js` regner eksemplene på domstol.no med motoren og G = 106 399 kr (G fra 1.5.2021, som eksemplene bruker):

| Eksempel | Domstolene | Motoren | Status |
|---|---|---|---|
| Ektefelle og særkullsbarn, formue 865 000 kr | Kari arver alt, 372 500 kr | Samme | Avklart |
| Samme, formue 1 000 000 kr | Kari 425 596 kr (4 G), barna 7 202 kr hver | Samme | Avklart |
| Samme, formue 4 000 000 kr | Kari 485 000 kr (¼), barna 727 500 kr hver | Samme | Avklart |
| Ektefelle uten barn, to søstre | Per arver alt (440 000 kr < 6 G) | Samme | Avklart |
| Søsken og nevøer | Åse 1 200 000 kr, Gerds sønner 600 000 kr hver | Samme | Avklart |

## B. Sikkerhetsstopp og avgrensninger

| Punkt | Paragraf | Ordrett | Hva veiviseren gjør | Status |
|---|---|---|---|---|
| F11: arv i flere ledd (fra #64) | Arveloven §§ 4–6 | § 4: «På samme måte arver fjernere livsarvinger»; § 6: «Fjernere livsarvinger etter besteforeldrene enn deres barnebarn har likevel ikke arverett etter loven» | Stopper når et barnebarn, en nevø eller niese, eller et barn av den som døde først, også er død og har egne barn. Motoren regner bare ett ledd | Stoppet |
| F14: forskudd, gavetidspunktet (fra #64) | Arveloven § 75 og § 180 sjette ledd; arveloven 1972 § 38; HR-2025-1182-A avsn. 20, 23, 41 | § 75: «skal ytelsen avkortes … hvis dette var satt som en betingelse for ytelsen»; HR avsn. 41: «For gaver som er gitt før 1. januar 2021, gjelder arveloven 1972 § 38» | Trekker fra bare når vilkårene for perioden er oppfylt; ellers stopp. Gaver både før og etter 2021 beregnes bare når svarene oppfyller vilkårene for begge periodene (se merknad under) | Stoppet/avklart |
| C1: pliktdel for dødsfall til og med 1.1.2022 | Arveloven § 180 fjerde ledd; arveloven 1972 § 29 | § 180: «avgjøres likevel etter §§ 50 til 55 i denne loven når arvelateren dør senere enn ett år etter lovens ikrafttredelse. Dør arvelateren før dette tidspunktet, gjelder reglene i lov 3. mars 1972 nr. 5 om arv m.m. kapittel IV»; 1972 § 29: «aldri større enn 1.000.000 kroner til kvart av barna» | Stopper når dødsfallet er fra 1.1.2021 til og med 1.1.2022, og et testament gir bort noe eller fordeler ulikt mellom barna. Motoren regner med 15 G, som ga barnet for mye | Stoppet |
| C2: forskudd når avdøde satt i uskifte | Arveloven 1972 § 39 | «Er det gitt forskot til sams livsarving … av midlar som blir rekna som felleseige når den eine ektemaken er død, skal avkorting gjerast i arven etter førstavdøde» | Stopper. Den nye loven har ingen tilsvarende regel, og veiviseren kan ikke dele gavene mellom de to arveoppgjørene | Stoppet |
| C3: særeie som skiftes mens felleseiet holdes i uskifte | Arveloven §§ 8–10, 14 | § 8: «ektefellen har uansett rett til en minstearv på fire ganger folketrygdens grunnbeløp» | Viser et spenn fra brøkdelen (¼, eller ½ uten barn) opp til minstearven (høyst hele særeiet), fordi loven ikke sier klart om minstearven gjelder når bare særeiet skiftes | Avgrenset |
| C4: gjeld mellom ektefeller | Ekteskapsloven § 58 | «Ektefellenes samlede formuer skal som utgangspunkt deles likt etter at det er gjort fradrag for gjeld …»; andre ledd: «kan i sin del fullt ut gjøre fradrag for den gjelden han eller hun har» | Varsel: veiviseren trekker all gjeld fra felles formue. Hadde én av ektefellene mer gjeld enn formue, kan delingen bli en annen | Avgrenset |
| C5: tidligere uskifte med særeie eller delvis oppgjør | Arveloven § 29 tredje og fjerde ledd | «skal uskifteformuen deles på grunnlag av verdiforholdet mellom ektefellenes særeier»; «Hvis det er gjennomført delvis arveoppgjør … skal det tas hensyn til det» | Varsel ved tidligere uskifte etter ekteskap: delingen er likt bare når ingen av disse gjelder | Avgrenset |
| Bo lagret før rettelsen | – | – | Lagringsmeldingen sier at andeler som er lagret fra veiviseren tidligere, kan være feil (`GuidePage.jsx`) | Avgrenset |

**Merknad om gaver «både før og etter 2021»:** planen var å stoppe alle slike svar. Ved nærmere ettersyn stilles spørsmålene om betingelse (gaver fra 2021) og om gaven var betydelig (gaver før 2021) hver for seg. PR #64 stopper allerede når svarene ikke oppfyller vilkårene for begge periodene. Det er bare når begge vilkårene er oppfylt at noe trekkes fra, og da gjelder trekket etter begge regelsettene. Derfor er det ikke lagt inn et ekstra stopp. En jurist bør bekrefte dette.

## C. Tekstrettelser (fra #63, gjort på nytt på dagens tekst)

| Punkt | Sted | Paragraf | Ordrett | Status |
|---|---|---|---|---|
| T6/T45, T49 | Fase 3, forskudd | § 75; 1972 § 38; HR-2025-1182-A | se F14 over; 1972 § 38: «monaleg gåve» | Avklart |
| T46 | Ordlisten (side og `glossary.js`), forskudd | §§ 2 og 75 | § 75: «Har en livsarving mottatt en ytelse …» | Avklart: «barn eller barnebarn», ikke bare «barn» |
| T11, T12, T24, T41, F13 | Ordlisten, minstearv; `glossary.js`; hjelpeteksten til testamentPartnerKnew | §§ 10 og 12 | § 10 annet ledd: «kan ikke fratas ektefellen ved testament»; § 12 annet ledd: «kan begrenses ved testament bare hvis han eller hun har fått kunnskap om testamentet … gjelder ikke hvis det var umulig eller urimelig vanskelig å varsle samboeren» | Avklart. § 12 har ingen beløpsgrense tilsvarende § 10, så samboerens arv kan begrenses helt |
| T23 | `rules.js` testamentLimitsPartnerKnew | §§ 10 og 12 | som over | Avklart. Kilden rettet fra § 13 til § 12 |
| T18, T40 | `rules.js` grandparentsInherit | § 6 | «Hvis det ikke er arvinger på den ene siden, går hele arven til arvingene på den andre siden» | Avklart |
| T25, T52 | Fase 2, privat skifte | § 116 første ledd | «minst én av de myndige arvingene overfor retten påta seg ansvaret» | Avklart |
| T26, T42 | Fase 2, 60 dager | §§ 117, 19, 34, 96, 127 | § 117: «Innen 60 dager etter dødsfallet eller innen en annen frist som retten setter» | Avklart. «Uten kostnad» er fjernet |
| T27, T58 | Ordlisten og `rules.js`, bo av liten verdi | § 95 | «en person som har ordnet med begravelsen, eller en annen som har stått den avdøde nær» | Avklart. Kronebeløpet i «Les mer» er tatt ut; tingretten avgjør |
| T28 | Ordlisten, proklama | § 102 | «seks uker fra siste kunngjøring. Krav som ikke meldes innen fristen, faller bort hvis ikke noe annet følger av lov» | Avklart |
| T29/T50 | Ordlisten, summarisk skifte | § 141 annet ledd | «Skiftes det mellom ektefellen eller samboeren og arvelaterens øvrige arvinger, og minst én av arvingene har påtatt seg ansvaret for arvelaterens forpliktelser, kan registrering og proklama unnlates» | Avklart, med vilkåret om gjeldsansvar |
| T30, T51 | Ordlisten, uskifte for samboer | § 32 | «felles bolig og innbo … bil og fritidsbolig med innbo som tjente til felles bruk» | Avklart |
| T31 | Fase 1, gravferd | Gravplassloven § 9 | «ektefelle, barn, foreldre, barnebarn, besteforeldre, søsken, søskens barn og foreldres søsken»; skriftlig erklæring; «over 18 år»; ved uenighet avgjør kommunen, og «Avgjørelsen kan ikke påklages» | Avklart |
| T32 | Fase 1, bankkonto | Avtaleloven § 21 | «Dør fuldmagtsgiveren, gjælder fuldmagten allikevel, forsaavidt ikke særlige grunde viser, at den skal falde bort»; den opphører når boet tas under offentlig skifte | Omskrevet: bankene sperrer vanligvis; spør banken om felleskonti og fullmakt. Bankpraksis er ikke lov og er ikke kontrollert |
| T33 | Fase 1, gravferdsstønad | NAV | Ikke behovsprøvd når avdøde var under 18 år | Avklart (samme som sjanse-sjekken) |
| T33b | Sjanse-sjekken for gravferdsstønad | nav.no/gravferd, lest 20.12.2026 | «Hvis avdøde er enslig og formuen er på 30 898 kroner eller mer, har du ikke rett til behovsprøvd gravferdsstønad. Hvis avdøde er gift/har partner/har samboer tas det utgangpunkt samlet formue, men det er fribeløp på 30 898 kroner. Hvis den samlede formuen er på 61 796 kroner eller mer, har du ikke rett …» Forsikring på grunn av dødsfallet og tjenestepensjon for måneden etter trekkes også fra. «Fristen for å søke er senest 6 måneder fra dato for begravelsen, bisettelsen eller seremonien.» | Rettet 20.12.2026: sjekken spør om ektefelle eller samboer og om formuen er over grensen, og sier «Trolig ingen gravferdsstønad» over grensen. Fristen står i sjekken og i fase 1 |
| T33c | Fase 1, båretransport | nav.no/baretransport, lest 20.12.2026 | «transportavstanden fra dødsstedet til gravplassen være mer enn 20 kilometer» | Avklart |
| T9, T35, T53 | Fase 5, forhåndsfastsetting | Skatteetaten | «Forhåndsfastsetting betyr at dere kan sende inn skattemeldingen så snart eiendeler og formue er fordelt til arvingene»; kan ikke kreves ved uskifte eller når én arving har overtatt alene | Avklart |
| T55, T56 | `rules.js` debtLiability og privateSkifte | § 116 første og andre ledd | «myndige»; andre ledd: under 3 G er ansvaret «begrenset til boets eiendeler etter at begravelsesomkostningene er dekket» | Avklart. «Sjelden et problem» og «Det koster ingenting» er fjernet |
| – | `rules.js` publicSkifte | – | «veileder gratis» kunne ikke bekreftes | Fjernet |

## D. Fordeling av innbo og løsøre (nytt)

| Tekst | Paragraf | Ordrett | Status |
|---|---|---|---|
| En arving kan overta en eiendel når ingen motsetter seg det; ved uenighet hvis gode grunner taler for det | § 104 første ledd | «kan arvingen overta eiendelen hvis gode grunner taler for det, og det ikke er noen rimelig grunn for de andre arvingene til å motsette seg det» | Avklart |
| Hver arving kan kreve salg av det som ikke overtas; ved offentlig skifte kan retten bestemme salg, også bare blant arvingene | § 104 andre og tredje ledd | «Enhver arving kan kreve at eiendeler i boet som ikke blir overtatt … blir solgt»; «retten bestemme at salg skal skje bare blant arvingene» | Avklart |
| Testamentet går foran | § 104 fjerde ledd | «gjelder bare hvis ikke noe annet følger av denne loven eller av testament» | Avklart |
| Avtalt verdi, veiledende eller bindende | § 105 | «overtas til den verdien arvingene er enige om … om verdsettelsen skal være veiledende eller bindende» | Avklart |
| Skiftetakst til markedsverdi; den som ber om den ved privat skifte, betaler på forskudd | § 106 | «Taksten skal svare til eiendelens omsetningsverdi»; «Ved privat skifte skal den som begjærer skiftetaksten, innbetale de antatte omkostningene forskuddsvis» | Avklart |
| Den som overtar mer enn arven, betaler mellomlegget | § 107 | «skal betale det overskytende til boet» | Avklart |
| Beslutninger krever enighet; fullmakt kan gis. Loddtrekning og runder gjelder fordi arvingene avtaler dem | § 120 første ledd | «Beslutninger under skiftet krever enighet mellom arvingene. Arvingene kan likevel gi én eller noen myndighet …» | Avklart. Loven har ingen regel om loddtrekning |
| Arving som ikke svarer eller har ukjent adresse | § 120 annet ledd | «Kravet om enighet omfatter heller ikke arving med ukjent adresse eller arving som ikke besvarer henvendelser om skiftet» | Nevnt forsiktig: «spør tingretten eller en advokat før dere går videre uten vedkommende» |
| Ektefellen kan overta felles bolig og innbo, med mindre det er åpenbart urimelig; forkjøpsrett | § 113 | «Hvis det ikke vil være åpenbart urimelig …»; «har ektefellen forkjøpsrett» | Avklart (ny regel spouseTakesOverHome) |
| Det samme for særeie, med mindre særlige grunner tilsier noe annet | § 114 første ledd | «Hvis ikke særlige grunner tilsier noe annet» | Avklart |
| Samboer: svakere rett, «når særlige grunner taler for det» | § 114 annet ledd; husstandsfellesskapsloven §§ 1 og 2 | § 2: «kan gjenlevende, når særlige grunner taler for det, … få … rett til å overta … vanlig innbo»; § 1: minst to år, eller felles barn | Avklart (ny regel cohabitantTakesOverHome) |
| Sikre, holde i stand og forsikre | § 119 bokstav d | «Eiendelene skal sikres, holdes i stand og eventuelt forsikres» | Avklart. Fotografering og notater er skrevet som råd, ikke krav |
| Forberedende rettsmøte, mekling og rettsforlik før offentlig skifte | § 131 | «Dommeren kan mekle mellom partene»; «kan det i rettsmøtet inngås rettsforlik» | Avklart. Gebyret (2 690 kr i 2026) er ikke nevnt i teksten |

**Ikke tatt med:** § 23 (gaver fra uskifteboet) står allerede i kildelisten (`arveloven_uskifte_gaver`). Teksten i fasene nevner ikke uskifte og innbo særskilt. Det bør vurderes i en senere runde.

## Fortsatt åpent

- **Forarbeidene er ikke lest.** Gjelder særlig spørsmålet i C3 (om minstearven gjelder når bare særeiet skiftes).
- **Unntaket i §§ 10 og 12** («umulig eller urimelig vanskelig å varsle»): teksten nevner det. Beregningen regner med begrensningen bare når svaret er «Ja».
- **§ 5 tredje ledd** (avdøde under 25 år): veiviseren opplyser om begrensningen og regner ikke med regelen.
- **Bankpraksis** (T32) er ikke kontrollert på nytt. Gravferdsstønaden (30 898 kr, for dødsfall fra 1.1.2026) er kontrollert mot nav.no/gravferd 20.12.2026.
- **Gebyrene** må kontrolleres når satsene for 2027 kommer.
