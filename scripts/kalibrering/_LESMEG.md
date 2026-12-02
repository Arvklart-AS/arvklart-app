# Kalibrering av verdianslaget

Kjører bildeanalysen og verdianslaget med nøyaktig samme prompt, skjema, validering og regler som `analyze-item` og
`estimate-value` (koden importeres fra `supabase/functions/_shared/`), mot gjenstander med kjent pris. Kaller bare
Anthropic, aldri Supabase.

Data og bilder legges **aldri** i repoet (`scripts/kalibrering/data/` er ignorert). En datamappe har `testsett.json` og
`bilder/<nr>_<finnkode>_<n>.jpg`.

```bash
# Node 22.18+ (leser TypeScript direkte). Ingen npm-pakker trengs.
export ANTHROPIC_API_KEY=…                                   # aldri i repoet eller i chat
node scripts/kalibrering/verdi.mjs scripts/kalibrering/data/finn                            # viser anslått kostnad
node scripts/kalibrering/verdi.mjs scripts/kalibrering/data/finn --prøv                     # to gjenstander
node scripts/kalibrering/verdi.mjs scripts/kalibrering/data/finn --bekreft --runder 2       # hele settet, to runder
node scripts/kalibrering/rapport.mjs scripts/kalibrering/data/finn/resultat-*.json          # rapport
```

Valg: `--modell claude-haiku-4-5` (sammenligning), `--innsats medium` (bildeanalysen), `--ut fil.json`.

Tre veier per gjenstand: **bilde** (bare bilder, som «Legg til flere»), **bilde+familie** (samme analyse og det
familien vet: type, merke, detaljer, tilstand) og **tekst** (det familien vet, uten bilder). Prisen og annonsens
fritekst sendes aldri. Har testsettet `materiale`, `stempel` og `vekt_g`, går de inn som familiens rettelse av
materialet (som svaret på «Er det ekte sølv?»), og metallverdien (`src/lib/verdi/metalValue.js`) regnes ut og sammenlignes
med salgsprisen.

**Fast deling:** gjenstander der FINN-koden slutter på 0, 1 eller 2 (rundt 30 %) holdes utenfor all justering av
prompt og regler, og brukes bare til å måle til slutt (`node scripts/kalibrering/rapport.mjs <fil> --utvalg utenfor`). Juster bare mot
`--utvalg justering`; ellers lærer vi bare testsettet utenat.

Fasiten i FINN-settet er annonsert pris da annonsen ble markert solgt, ikke avtalt sluttpris, og én annonse er ett
salg, ikke markedsverdien. Med 20 gjenstander er tallene retningsgivende, ikke statistisk sikre; med 86 er de bedre, men fortsatt ett salg per gjenstand.
