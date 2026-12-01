# Kildekoden til nettsiden og appen

| Mappe eller fil | Innhold |
|-----------------|---------|
| `main.jsx` | Inngangen i nettleseren (hydrering av forhåndsrendrede sider) |
| `App.jsx` | Alle rutene, innloggingen og toppmenyen |
| `appPages.js` | App-sidene som lastes ved behov (code splitting) |
| `pages/` | Én fil per side, ordnet etter del av tjenesten |
| `components/` | Byggeklosser som brukes på flere sider |
| `lib/` | Logikk og kall mot Supabase, uten skjermbilder |
| `hooks/` | React-hooks |
| `nettsted/` | Designsystemet for de offentlige markedssidene (layout, seksjoner og `site.css`) |
| `seo/` | Forhåndsrendering, metadata, sitemap og guidene (byggesteget) |

All tekst skrives med `L('norsk', 'english')` fra `lib/oversettelse/lang.js`. Appen bruker inline `style` med
fargene fra CLAUDE.md; bare markedssidene har egen CSS (`nettsted/site.css`).
