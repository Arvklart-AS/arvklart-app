# Nettlesertester (e2e)

Ekte Chromium (`CHROMIUM_PATH`) med simulert Supabase. `run.sh` starter Vite og kjører alle filene, så bygger
nettstedet og kjører resten mot det med hodene og omskrivingene fra `vercel.json` (`staticServer.mjs`).

**Mot utviklingsserveren:** `journey.mjs` (kundereisen og betaling), `addItemsPage.mjs` («Legg til flere»),
`a11y.mjs` (WCAG 2.2 med axe), `itemGuard.mjs` (hvem kan kaste, endre verdi og slette), `reason.mjs` (begrunnelse),
`language.mjs` (språk per konto), `images.mjs` (signerte bilder), `market.mjs` («Sammenlign med markedet»),
`distribution.mjs` (fordelingen), `enogen.mjs` («Én og én» på mobil, som erstatter sveipingen), `demo.mjs` (demoen), `founder.mjs` (GDPR-fanen)

**Mot bygget:** `csp.mjs` (sikkerhetshoder), `seo.mjs` (forhåndsrendering og hoder), `guides.mjs` (guidene),
`veiviser.mjs` (`/veiviser`), `chunks.mjs` (budsjettet for JavaScript), `analytics.mjs` (statistikk med samtykke)

`fixtures.mjs` har det felles oppsettet: et lite testbo og en innlogget bruker.
