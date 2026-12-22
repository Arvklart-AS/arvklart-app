# Skript

Kjøres med Node fra roten av repoet, for hånd eller av GitHub Actions. Ingen av dem er en del av appen.

| Fil | Hva |
|-----|-----|
| `check-seo.mjs <url> [--production]` | Teknisk SEO mot en ekte utrulling (`seo-preview.yml`) |
| `smoke-browser.mjs` | Røyktest i ekte nettleser mot en utrulling (`smoke.yml`) |
| `demo-identity.mjs` | Merker demokontoene (`app_metadata.arvklart_demo`). Tørrkjøring som standard, endrer produksjonen bare med flagg og godkjenning |
| `kjoreskript.mjs [--sjekk]` | Lager kjøreskriptene i `supabase/kjoring/2026-12/` fra migreringsfilene (én transaksjon per migrering, med kontroller og registrering) |
| `metal-price.mjs` | Henter spotprisen på sølv og gull og skriver `supabase/functions/_shared/verdi/metalPrices.ts` (omtrent én gang i måneden) |
| `backup/` | Sikkerhetskopi av database og filer, med gjenoppretting |
| `kalibrering/` | Kalibrering av AI-ens verdianslag mot gjenstander med kjent pris (kaller bare Anthropic) |
