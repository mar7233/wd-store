#!/usr/bin/env bash
# Encrypted database backup. Needs: supabase CLI (linked project) and age (https://age-encryption.org).
#   AGE_RECIPIENT=age1... ./scripts/backup.sh            -> backups/wd-YYYYmmdd-HHMM.sql.age
# Restore test (into a throwaway project or local `supabase start`):
#   age -d -i key.txt backups/wd-....sql.age | psql "$RESTORE_DB_URL"
set -euo pipefail
: "${AGE_RECIPIENT:?set AGE_RECIPIENT to your age public key}"
mkdir -p backups
stamp=$(date +%Y%m%d-%H%M)
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
supabase db dump --data-only -f "$tmp.data"
supabase db dump -f "$tmp.schema"
cat "$tmp.schema" "$tmp.data" | age -r "$AGE_RECIPIENT" -o "backups/wd-$stamp.sql.age"
rm -f "$tmp.data" "$tmp.schema"
echo "backups/wd-$stamp.sql.age"
