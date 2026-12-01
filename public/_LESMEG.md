# Offentlige filer

Alt her publiseres som det er, på samme sti (for eksempel `public/robots.txt` → `www.arvklart.no/robots.txt`).
Stiene er nettadresser, så filer og mapper her må ikke flyttes eller døpes om uten at alle lenker oppdateres.
Beskrivelsesfilene (`_LESMEG.md`) publiseres ikke; byggesteget fjerner dem (`src/seo/vitePlugin.js`).

| Fil eller mappe | Innhold |
|-----------------|---------|
| `arveveiviser/` | Arveveiviseren (vanlig JavaScript, ingen React) |
| `nettsted/` | Skjermbilder, portretter, logo og produktfilm til markedssidene |
| `fonter/` | Bodoni Moda (selvhostet) med lisens |
| `404.html` | Siden for ukjente adresser og utkast (HTTP 404) |
| `seo-early.js` | Kjører før appen på forhåndsrendrede sider: skjuler den norske teksten for engelsk og innloggede til appen tar over |
| `robots.txt` | Regler for søkemotorer (aldri `Disallow` for å skjule sider) |
| `hero-bg.jpg` | Delingsbildet (`og:image`) |
| `ARVKLART Horizontal Negative.svg` | Logoen i toppmenyen, på guidene og 404-siden |
| `Arvklart Favicon.svg` | Ikonet i nettleserfanen |
