#!/usr/bin/env bash
# Gjenoppretter databasedelen av en sikkerhetskopi i en tom Supabase-database, i én transaksjon:
#   bash scripts/backup/restore-db.sh <database-URL> <mappe med roles.sql, schema.sql, storage.sql, data.sql>
# Brukes av run-backup.sh (gjenopprettingstesten), drill.sh og ved ekte gjenoppretting (docs/sikkerhetskopi.md).
# Rekkefølgen er Supabases egen (roller, skjema, data uten triggere), med to tillegg fra gjenopprettingstesten:
# pre-restore.sql (ingen automatiske rettigheter for klientrollene) og storage.sql (policyene på filene).
set -euo pipefail
URL=${1:?database-URL}; DIR=${2:?mappe}
HERE=$(cd "$(dirname "$0")" && pwd)
for f in roles.sql schema.sql storage.sql data.sql; do [ -f "$DIR/$f" ] || { echo "Mangler $DIR/$f"; exit 1; }; done
psql "$URL" -X -q --single-transaction -v ON_ERROR_STOP=1 \
  -f "$DIR/roles.sql" -f "$HERE/pre-restore.sql" -f "$DIR/schema.sql" -f "$DIR/storage.sql" \
  -c 'SET session_replication_role = replica' -f "$DIR/data.sql" >/dev/null
