# Tester

Testene ligger i de samme temamappene som koden de tester, så testen for `src/lib/verdi/valueAdvice.js` er
`test/lib/verdi/valueAdvice.test.js`.

| Mappe | Tester | Kjøres med |
|-------|--------|------------|
| `lib/` | Logikken i `src/lib/` | `npm test` |
| `functions/` | Edge-funksjonenes logikk (`supabase/functions/_shared/`) | `npm test` |
| `arveveiviser/` | Arveveiviseren (`public/arveveiviser/`) | `npm test` |
| `seo/` | Forhåndsrendering, metadata, guidene og markedssidenes bilder | `npm test` |
| `scripts/` | Skriptene i `scripts/` (sikkerhetskopien og demokontoene) | `npm test` |
| `db/` | Tilgangsregler og spørringer mot ekte Postgres + PostgREST | `npm run test:db` (Docker) |
| `e2e/` | Nettlesertester i Chromium med simulert Supabase, og mot det bygde nettstedet | `npm run test:e2e` |
| `e-postmaler/` | E-postmalene (`render.go`, Go) | GitHub Actions |
| `testdata/` | Faste data testene bruker | – |

`npm test` finner alle `*.test.js` under `test/`, på alle nivåer. Alt kjøres på hver PR (`.github/workflows/test.yml`).
