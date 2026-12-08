# GitHub Actions

| Fil | Når | Hva |
|-----|-----|-----|
| `test.yml` | hver PR (og for hånd) | Enhetstester, bygg, e2e i Chromium, databasetester i Docker og e-postmalene |
| `backup.yml` | hver natt, kveldssjekk kl. 22 UTC, og påminnelse om øvelse 1. i måneden | Sikkerhetskopi av database og filer, med testet gjenoppretting (`scripts/backup/`, `docs/sikkerhetskopi.md`). Kveldssjekken åpner en sak hvis det ikke er kommet en kopi det døgnet |
| `seo-preview.yml` | hver utrulling hos Vercel (og for hånd) | Teknisk SEO mot forhåndsvisningen og produksjonen (`scripts/check-seo.mjs`) |
| `smoke.yml` | hver utrulling hos Vercel (og for hånd) | Røyktest i ekte nettleser (`scripts/smoke-browser.mjs`) |

Sjekkene mot utrullinger rapporterer bare; tilbakerulling er manuell (Instant Rollback i Vercel).
