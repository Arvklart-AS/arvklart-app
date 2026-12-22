# Tester for skriptene

- `kjoreskript.test.js` – at kjøreskriptene i `supabase/kjoring/2026-12/` er laget fra migreringsfilene slik de står nå
- `demoIdentity.test.js` – `scripts/demo-identity.mjs` mot simulert Supabase
- `backup/backup.test.js` – sikkerhetskopien (`scripts/backup/`): ren logikk og hele veien med ekte age-kryptering.
  Hoppes over hvis `age` ikke er installert
