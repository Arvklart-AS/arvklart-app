#!/usr/bin/env bash
# Gjenopprettingsøvelse (månedlig, se docs/sikkerhetskopi.md): hele veien fra lageret til en kjørende Supabase,
# med den private age-nøkkelen. Kjøres av en founder på egen maskin, aldri i CI og aldri mot produksjonen.
#
#   BACKUP_S3_BUCKET=… AWS_…=… bash scripts/backup/drill.sh ~/arvklart-age.key [snapshot-id|latest]
#
#  1. Henter og dekrypterer kopien, og kontrollerer hver fil mot SHA-256 (kryptert og ukryptert).
#  2. Starter en tom, lokal Supabase, gjenoppretter databasen og sammenligner fingeravtrykket med produksjonens
#     fra da kopien ble tatt.
#  3. Laster alle filene opp til den lokale Storage og henter dem ned igjen for å sammenligne innholdet.
# Resultatet føres i loggen i docs/sikkerhetskopi.md. Arbeidsmappa (med personopplysninger) slettes til slutt.
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
CLI=(node "$ROOT/scripts/backup/cli.mjs")
. "$ROOT/scripts/backup/supabase-cli.sh"
IDENTITY=${1:?Oppgi fila med den private age-nøkkelen}
SNAP=${2:-latest}
umask 077
WORK=$(mktemp -d)
LOCAL="$WORK/local"
cleanup() { sb_stop_local "$LOCAL"; rm -rf "$WORK"; }
trap cleanup EXIT
START=$(date +%s)

echo "1/3 Henter og dekrypterer kopien ($SNAP) …"
"${CLI[@]}" restore --id "$SNAP" --identity "$IDENTITY" --dir "$WORK/out"

MAJOR=$(node -e 'const f=require(process.argv[1]); console.log(f.postgresMajor ?? 17)' "$WORK/out/SEALED.json" 2>/dev/null || echo 17)
echo "2/3 Gjenoppretter databasen i en tom, lokal Supabase (Postgres $MAJOR) …"
sb_start_local "$LOCAL" "$MAJOR" kong,postgrest
DB="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
bash "$ROOT/scripts/backup/restore-db.sh" "$DB" "$WORK/out/db"
psql "$DB" -X -q -f "$ROOT/scripts/backup/fingerprint.sql" | tail -n 1 > "$WORK/restored.json"
node -e 'const f=require(process.argv[1]); const fs=require("fs"); fs.writeFileSync(process.argv[2], JSON.stringify(f.before)); fs.writeFileSync(process.argv[3], JSON.stringify(f.after))' \
  "$WORK/out/fingerprint.json" "$WORK/before.json" "$WORK/after.json"
"${CLI[@]}" compare "$WORK/restored.json" "$WORK/before.json" "$WORK/after.json"

echo "3/3 Laster filene opp til den lokale Storage og kontrollerer dem …"
export TARGET_SERVICE_ROLE_KEY
TARGET_SERVICE_ROLE_KEY=$(cd "$LOCAL" && supabase status -o env 2>/dev/null | sed -n 's/^SERVICE_ROLE_KEY="\(.*\)"$/\1/p')
[ -n "$TARGET_SERVICE_ROLE_KEY" ] || { echo "Fant ikke service role-nøkkelen til den lokale Supabase"; exit 1; }
"${CLI[@]}" upload --dir "$WORK/out" --target http://127.0.0.1:54321 --confirm 127.0.0.1
"${CLI[@]}" check-files --dir "$WORK/out" --target http://127.0.0.1:54321

echo
echo "Øvelsen er bestått: $(node -e 'const s=require(process.argv[1]); console.log(`${s.id}, ${s.summary.tables} tabeller, ${s.summary.rows} rader, ${s.summary.files} filer`)' "$WORK/out/SEALED.json")"
echo "Tid fra start til gjenopprettet: $(( ($(date +%s) - START) / 60 )) min. Før resultatet i loggen i docs/sikkerhetskopi.md."
