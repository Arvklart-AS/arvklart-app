# Arvklart

Norsk tjeneste for arveoppgjør: familien samler gjenstandene i boet, sier hva de ønsker seg, fordeler og dokumenterer.
React 18 + Vite i nettleseren, Supabase (database, innlogging, lagring og edge-funksjoner) på serveren, og
utrulling hos Vercel fra `main`.

Regler for arbeidet (grener, farger, språk, database, personvern) står i [CLAUDE.md](CLAUDE.md). Hver mappe har en
`_LESMEG.md` som sier hva som ligger der. I VS Code står den øverst i mappen (innstillingen i `.vscode/settings.json`
viser filer før mapper, og skjuler `node_modules/` og `dist/`).

## Hvor ligger hva

| Mappe | Innhold |
|-------|---------|
| [src/](src/) | Appen og de offentlige sidene (React) |
| [public/](public/) | Filer som publiseres som de er: veiviseren, bilder, fonter, robots.txt |
| [content/](content/) | Guidene på /guider/<slug>, skrevet i Markdown |
| [supabase/](supabase/) | Database (migreringer), edge-funksjoner, e-postmaler og demodata |
| [test/](test/) | Alle testene: enhet, database og nettleser (e2e) |
| [scripts/](scripts/) | Skript som kjøres for hånd eller av GitHub Actions (SEO-sjekk, røyktest, sikkerhetskopi, kalibrering av verdianslaget …) |
| [docs/](docs/) | Lengre beskrivelser og rutiner |
| [.github/workflows/](.github/workflows/) | Testene på hver PR, sikkerhetskopi, SEO-sjekk og røyktest |

Filene i roten: `index.html` (appens HTML-skall), `vite.config.js` (bygget), `vercel.json` (ruting og sikkerhetshoder
hos Vercel), `package.json` (med `package-lock.json`, `.env.example` og `.gitignore` samlet under seg i VS Code).

## Kommandoer

```bash
npm ci             # installer avhengighetene (låst i package-lock.json)
npm run dev        # utviklingsserver
npm run build      # bygg til dist/
npm test           # enhetstester
npm run test:db    # databasetester (krever Docker)
npm run test:e2e   # nettlesertester (krever Chromium, CHROMIUM_PATH)
```
