# Logikk

Kode uten skjermbilder: regler, beregninger, tekster og kall mot Supabase. Mye er ren logikk som testes med
`node --test` i `test/lib/` (samme temamapper som her).

| Mappe eller fil | Innhold |
|-----------------|---------|
| `supabase.js` | Supabase-klienten og vanlige spørringer. Skal ikke endres uten diskusjon (kan bryte innloggingen) |
| `oversettelse/` | Språk (`L()`), språk per konto og formatering av tall, kroner og datoer |
| `navigasjon/` | Rutene (`HOME`, `APP_HOME`) og lasting av sider ved behov |
| `utseende/` | Fargene og CSS-en i den mørke appen, og tekststørrelse |
| `bo/` | Boet: oversikten, hva som gjenstår, svar fra arvingene, kategorier, filtre, invitasjon og veiviseren |
| `fordeling/` | Fordelingen: tildeling, mottakere, jevn fordeling, ingen vil ha, godkjenning, logg og protokoll (PDF) |
| `ai/` | AI-analyse av bilder: samtykke, kall, forslag og familiens rettelser |
| `verdi/` | Verdianslag: når et beløp vises, sammenligninger, sølv og metallpriser |
| `bilder/` | Opplasting, forminsking og signerte URL-er for bilder |
| `betaling/` | Betaling for nye bo (Stripe Checkout) |
| `personvern/` | Statistikk med samtykke, dataeksport (PDF) og datoen for personvernerklæringen |
| `demo/` | Demokontoene og demoinnloggingen |
| `founder/` | Founder-dashboardet (tilgang og GDPR-fanen) |
