# Felles for run-backup.sh og drill.sh: Supabase CLI 2.x og 3.x har ulike flagg og konfigurasjonsfiler.
# shellcheck shell=bash

# Dump fra en database-URL: 2.x har --db-url, 3.x har --remote=<url>.
sb_dump() {
  local url=$1; shift
  if supabase db dump --help 2>&1 | grep -q -- '--db-url'; then
    supabase db dump --db-url "$url" "$@"
  else
    supabase db dump --remote="$url" "$@"
  fi
}

# sed -i virker ulikt i GNU sed (Linux, CI) og BSD sed (Mac), så filen skrives om via en midlertidig fil.
sb_sed() { sed "$1" "$2" > "$2.tmp" && mv "$2.tmp" "$2"; }

# Tom, lokal Supabase i mappa $1 med Postgres-versjon $2. Bare databasen, Auth og Storage (skjemaene deres),
# pluss det som står i $3 (f.eks. kong for Storage-API-et i øvelsen).
sb_start_local() {
  local dir=$1 major=$2 keep=${3:-}
  mkdir -p "$dir"
  (cd "$dir" && supabase init </dev/null >/dev/null 2>&1)
  if [ -f "$dir/supabase/config.toml" ]; then
    sb_sed "s/^major_version = .*/major_version = $major/" "$dir/supabase/config.toml"
  elif [ -f "$dir/supabase/config.jsonc" ]; then
    sb_sed "s/\"major_version\": [0-9]*/\"major_version\": $major/" "$dir/supabase/config.jsonc"
  else
    echo "supabase init laget ingen konfigurasjon i $dir"; return 1
  fi
  local exclude="realtime,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor"
  for k in ${keep//,/ }; do exclude=$(echo ",$exclude," | sed "s/,$k,/,/; s/^,//; s/,$//"); done
  # Aldri data fra en tidligere, avbrutt kjøring
  (cd "$dir" && supabase stop --no-backup >/dev/null 2>&1 || true)
  (cd "$dir" && supabase start -x "$exclude" >/dev/null)
}

sb_stop_local() { [ -d "${1:-}" ] && (cd "$1" && supabase stop --no-backup >/dev/null 2>&1) || true; }
