# Sikkerhetskopi

Nattlig kopi av databasen og filene i Supabase Storage, kryptert med age og lagret utenfor Supabase. Rutinen,
nøklene og gjenopprettingen står i [docs/sikkerhetskopi.md](../../docs/sikkerhetskopi.md).

| Fil | Hva |
|-----|-----|
| `run-backup.sh` | Hele kjøringen hver natt (`.github/workflows/backup.yml`): dump, gjenopprettingstest, sammenligning og lagring |
| `cli.mjs` | Filene i Storage, forsegling, lagringstid, kontroll og gjenoppretting |
| `lib.mjs` | Ren logikk (nøkler, utvalg, lagringstid, sammenligning), testet i `test/scripts/backup/` |
| `age.mjs` | Kryptering til de offentlige nøklene |
| `store.mjs` | Lageret: S3-kompatibel bøtte eller lokal mappe |
| `restore-db.sh` | Gjenoppretter databasen i en tom Supabase-database |
| `drill.sh` | Månedlig gjenopprettingsøvelse på egen maskin, aldri mot produksjonen |
| `supabase-cli.sh` | Felles for ulike versjoner av Supabase CLI |
| `fingerprint.sql` | Antall rader og md5 per tabell, for å sammenligne kopien med produksjonen |
| `pre-restore.sql`, `storage-policies.sql` | SQL som trengs for at en gjenoppretting blir lik produksjonen |
