#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${PGSERVICEFILE:?Set PGSERVICEFILE to a protected libpq service file}"
: "${JERRY_BACKUP_RECIPIENT:?Set JERRY_BACKUP_RECIPIENT to an age public recipient}"
: "${BACKUP_FILE:?Set BACKUP_FILE to the destination .age file}"
service="${JERRY_BACKUP_PGSERVICE:-jerry_backup}"

[[ "$service" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "Invalid PostgreSQL service name." >&2; exit 2; }
command -v pg_dump >/dev/null
command -v age >/dev/null
command -v sha256sum >/dev/null
[[ -f "$PGSERVICEFILE" && -f "$(dirname "$PGSERVICEFILE")/$(basename "$PGSERVICEFILE")" ]]
[[ "$BACKUP_FILE" == *.age ]] || { echo "BACKUP_FILE must end in .age" >&2; exit 2; }
[[ ! -e "$BACKUP_FILE" && ! -e "$BACKUP_FILE.sha256" ]] || { echo "Refusing to overwrite an existing backup." >&2; exit 2; }

dir="$(dirname "$BACKUP_FILE")"
mkdir -p "$dir"
tmp="$BACKUP_FILE.tmp.$$"
sum_tmp="$BACKUP_FILE.sha256.tmp.$$"
cleanup() { rm -f "$tmp" "$sum_tmp"; }
trap cleanup EXIT

# Use a libpq service file so the database password is not placed in argv.
pg_dump --dbname="service=$service" --format=custom --no-owner --no-acl --no-password \
  | age --recipient "$JERRY_BACKUP_RECIPIENT" --output "$tmp"

test -s "$tmp"
(
  cd "$dir"
  sha256sum "$(basename "$tmp")" > "$sum_tmp"
)
mv "$tmp" "$BACKUP_FILE"
# Recompute against the final filename; sidecar contains only the encrypted file hash.
(
  cd "$dir"
  sha256sum "$(basename "$BACKUP_FILE")" > "$sum_tmp"
)
mv "$sum_tmp" "$BACKUP_FILE.sha256"
trap - EXIT
printf 'Encrypted PostgreSQL backup created: %s\n' "$BACKUP_FILE"
printf 'SHA-256 sidecar created: %s.sha256\n' "$BACKUP_FILE"
