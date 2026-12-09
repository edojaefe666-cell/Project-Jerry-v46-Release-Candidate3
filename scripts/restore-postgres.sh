#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${PGSERVICEFILE:?Set PGSERVICEFILE to a protected libpq service file}"
: "${JERRY_RESTORE_IDENTITY_FILE:?Set path to the offline age identity file}"
: "${BACKUP_FILE:?Set BACKUP_FILE to the encrypted .age backup}"
service="${JERRY_RESTORE_PGSERVICE:-jerry_restore}"

[[ "$service" =~ ^[A-Za-z0-9_.-]+$ ]] || { echo "Invalid PostgreSQL service name." >&2; exit 2; }
command -v pg_restore >/dev/null
command -v psql >/dev/null
command -v age >/dev/null
command -v sha256sum >/dev/null
[[ -f "$PGSERVICEFILE" && -f "$JERRY_RESTORE_IDENTITY_FILE" ]]
[[ -f "$BACKUP_FILE" && -f "$BACKUP_FILE.sha256" ]]
[[ "$BACKUP_FILE" == *.age ]] || { echo "BACKUP_FILE must end in .age" >&2; exit 2; }

# Verify the encrypted artifact before decrypting. The identity is never copied.
(
  cd "$(dirname "$BACKUP_FILE")"
  sha256sum --check "$(basename "$BACKUP_FILE").sha256"
)

# Refuse to restore into a database containing user objects. Create a fresh,
# separate target database first; this script never drops or cleans objects.
objects="$(psql "service=$service" -XAtq --no-password -c "
  SELECT count(*)
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
    AND c.relkind IN ('r','p','v','m','S','f')
")"
[[ "$objects" == "0" ]] || { echo "Restore target is not empty; refusing to continue." >&2; exit 3; }

# Validate that the encrypted archive decrypts and is a readable pg_dump archive.
age --decrypt --identity "$JERRY_RESTORE_IDENTITY_FILE" "$BACKUP_FILE" \
  | pg_restore --list >/dev/null

# No --clean/--create: target must be pre-created and empty.
age --decrypt --identity "$JERRY_RESTORE_IDENTITY_FILE" "$BACKUP_FILE" \
  | pg_restore --exit-on-error --no-owner --no-acl --dbname="service=$service" --no-password

printf 'Restore completed into the pre-created empty PostgreSQL service: %s\n' "$service"
