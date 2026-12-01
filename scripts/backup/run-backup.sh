#!/usr/bin/env bash
# Nattlig sikkerhetskopi av Arvklart (kjøres av .github/workflows/backup.yml; rutinen står i docs/sikkerhetskopi.md):
#
#  1. Fingeravtrykk av produksjonen (før), dump av databasen slik Supabase anbefaler (roller, skjema, data),
#     fingeravtrykk (etter).
#  2. Gjenopprettingstest: dumpen legges inn i en tom, lokal Supabase (samme Postgres-versjon), og fingeravtrykket
#     der må være likt produksjonen for hver tabell, policy, funksjon og rettighet. Ellers lagres ingenting.
#  3. Filene i Storage (alle bøtter) kopieres, bare nye og endrede.
#  4. Alt krypteres med age og legges i lageret utenfor Supabase; SEALED.json skrives sist.
#  5. Lagringstid (BACKUP_KEEP_DAYS), kontroll av lageret og av at siste kopi er fersk.
#
# Krever: SUPABASE_DB_URL (Session pooler, postgres-brukeren), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
# BACKUP_AGE_RECIPIENTS, BACKUP_INDEX_KEY og lageret (BACKUP_S3_BUCKET + AWS_*, eller BACKUP_LOCAL_DIR).
# Verktøy: supabase (CLI), docker, psql, age, node, aws (ved S3).
set -euo pipefail
cd "$(dirname "$0")/../.."
ROOT=$PWD
CLI=(node "$ROOT/scripts/backup/cli.mjs")
FP="$ROOT/scripts/backup/fingerprint.sql"
. "$ROOT/scripts/backup/supabase-cli.sh"

for v in SUPABASE_DB_URL SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY BACKUP_AGE_RECIPIENTS BACKUP_INDEX_KEY; do
  [ -n "${!v:-}" ] || { echo "Mangler $v"; exit 1; }
done
[ -n "${BACKUP_S3_BUCKET:-}${BACKUP_LOCAL_DIR:-}" ] || { echo "Mangler lageret: BACKUP_S3_BUCKET eller BACKUP_LOCAL_DIR"; exit 1; }

ID=$(date -u +%Y-%m-%dT%H%M%SZ)
WORK=$(mktemp -d)
LOCAL=""
cleanup() { sb_stop_local "$LOCAL"; rm -rf "$WORK"; }
trap cleanup EXIT
umask 077
mkdir -p "$WORK/snap/db"
echo "Sikkerhetskopi $ID"

fingerprint() { psql "$1" -X -q -f "$FP" | tail -n 1; }

# --- Tom, lokal Supabase å gjenopprette i (samme Postgres-versjon som produksjonen). BACKUP_RESTORE_DB_URL kan
# peke på en tom database du har satt opp selv; da prøves det ikke på nytt.
MAJOR=$(psql "$SUPABASE_DB_URL" -X -tAc "select current_setting('server_version_num')::int / 10000")
start_local() {
  sb_stop_local "$LOCAL"
  LOCAL="$WORK/local"; rm -rf "$LOCAL"
  echo "Starter tom, lokal Supabase (Postgres $MAJOR) for gjenopprettingstesten …"
  sb_start_local "$LOCAL" "$MAJOR"
  RESTORE_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
}
if [ -n "${BACKUP_RESTORE_DB_URL:-}" ]; then RESTORE_URL=$BACKUP_RESTORE_DB_URL; else start_local; fi
EMPTY=$(psql "$RESTORE_URL" -X -tAc "select count(*) from pg_tables where schemaname = 'public'")
[ "$EMPTY" = "0" ] || { echo "Databasen for gjenopprettingstesten er ikke tom ($EMPTY tabeller i public)"; exit 1; }

# --- Dump og gjenopprettingstest (ett nytt forsøk hvis produksjonen endret seg mens dumpen ble tatt)
ok=""
for attempt in 1 2; do
  fingerprint "$SUPABASE_DB_URL" > "$WORK/before.json"
  sb_dump "$SUPABASE_DB_URL" -f "$WORK/snap/db/roles.sql" --role-only
  sb_dump "$SUPABASE_DB_URL" -f "$WORK/snap/db/schema.sql"
  # Utelatt: Supabases interne tabeller som postgres ikke kan skrive ved gjenoppretting (vektortabellene i storage,
  # som Supabase selv anbefaler å utelate, og vault.secrets, som er kryptert med prosjektets egen nøkkel og uansett
  # ikke kan leses i et nytt prosjekt; Arvklart bruker ikke Vault). Migreringstabellene utelater CLI-en selv.
  sb_dump "$SUPABASE_DB_URL" -f "$WORK/snap/db/data.sql" --use-copy --data-only \
    -x storage.buckets_vectors -x storage.vector_indexes -x vault.secrets ${BACKUP_DUMP_EXCLUDE:-}
  psql "$SUPABASE_DB_URL" -X -q -f "$ROOT/scripts/backup/storage-policies.sql" > "$WORK/snap/db/storage.sql"
  fingerprint "$SUPABASE_DB_URL" > "$WORK/after.json"

  # Gjenopprett slik docs/sikkerhetskopi.md beskriver (restore-db.sh), i én transaksjon
  if [ "$attempt" = 2 ]; then
    [ -z "${BACKUP_RESTORE_DB_URL:-}" ] || break
    start_local
  fi
  bash "$ROOT/scripts/backup/restore-db.sh" "$RESTORE_URL" "$WORK/snap/db"
  fingerprint "$RESTORE_URL" > "$WORK/restored.json"
  if "${CLI[@]}" compare "$WORK/restored.json" "$WORK/before.json" "$WORK/after.json"; then ok=1; break; fi
  cmp -s "$WORK/before.json" "$WORK/after.json" && break   # avvik uten endringer i prod: en ekte feil, ikke prøv igjen
  echo "Produksjonen endret seg under dumpen; prøver én gang til"
done
[ -n "$ok" ] || { echo "Gjenopprettingstesten feilet: kopien lagres ikke"; exit 1; }
node -e '
  const fs = require("fs"), r = f => JSON.parse(fs.readFileSync(f, "utf8"))
  const [w] = process.argv.slice(1)
  fs.writeFileSync(`${w}/snap/fingerprint.json`, JSON.stringify({ before: r(`${w}/before.json`), after: r(`${w}/after.json`), restored: r(`${w}/restored.json`), restoreTest: { at: new Date().toISOString(), ok: true } }))
' "$WORK"

# --- Filene i Storage
psql "$SUPABASE_DB_URL" -X -q -tA -c "select coalesce(json_agg(json_build_object('bucket', bucket_id, 'name', name, 'size', (metadata->>'size')::bigint, 'etag', metadata->>'eTag', 'mimetype', metadata->>'mimetype') order by bucket_id, name), '[]') from storage.objects" > "$WORK/objects.json"
"${CLI[@]}" files --objects "$WORK/objects.json" --dir "$WORK/snap"

# --- Forsegling, lagringstid og kontroll
printf '{"postgresMajor":%s,"restoreTest":"ok","runUrl":"%s"}' "$MAJOR" "${RUN_URL:-}" > "$WORK/extra.json"
"${CLI[@]}" seal --id "$ID" --dir "$WORK/snap" --extra "$WORK/extra.json"
"${CLI[@]}" prune
"${CLI[@]}" verify
"${CLI[@]}" status
echo "Ferdig: $ID"
