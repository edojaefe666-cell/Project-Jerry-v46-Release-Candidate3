#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${PGSERVICEFILE:?Set PGSERVICEFILE}"
: "${JERRY_BACKUP_RECIPIENT:?Set age public recipient}"
: "${JERRY_RESTORE_IDENTITY_FILE:?Set age identity file}"
: "${BACKUP_TEST_DIR:?Set isolated temporary test directory}"

command -v createdb >/dev/null
command -v dropdb >/dev/null
command -v psql >/dev/null
source_service="${JERRY_BACKUP_PGSERVICE:-jerry_backup}"
mkdir -p "$BACKUP_TEST_DIR"
backup="$BACKUP_TEST_DIR/jerry-test-backup.age"
cleanup() {
  dropdb --if-exists --maintenance-db="service=$source_service" jerry_backup_source_test >/dev/null 2>&1 || true
  dropdb --if-exists --maintenance-db="service=$source_service" jerry_backup_restore_test >/dev/null 2>&1 || true
  rm -f "$backup" "$backup.sha256"
}
trap cleanup EXIT

createdb --maintenance-db="service=$source_service" jerry_backup_source_test
createdb --maintenance-db="service=$source_service" jerry_backup_restore_test

# The CI workflow writes this file and its synthetic credentials with mode 0600.
cat >> "$PGSERVICEFILE" <<EOF

[jerry_backup_source]
host=127.0.0.1
port=5432
dbname=jerry_backup_source_test
user=jerry_test
password=jerry_test_only
sslmode=disable

[jerry_backup_restore]
host=127.0.0.1
port=5432
dbname=jerry_backup_restore_test
user=jerry_test
password=jerry_test_only
sslmode=disable
EOF
chmod 600 "$PGSERVICEFILE"
export JERRY_BACKUP_PGSERVICE=jerry_backup_source
export JERRY_RESTORE_PGSERVICE=jerry_backup_restore

psql "service=$JERRY_BACKUP_PGSERVICE" -Xv ON_ERROR_STOP=1 -q <<'SQL'
CREATE TABLE backup_fixture (id integer PRIMARY KEY, payload text NOT NULL);
INSERT INTO backup_fixture VALUES (1, 'restore-verification'), (2, 'second-row');
SQL

BACKUP_FILE="$backup" scripts/backup-postgres.sh
BACKUP_FILE="$backup" scripts/restore-postgres.sh

actual="$(psql "service=$JERRY_RESTORE_PGSERVICE" -XAtq -c "SELECT count(*) || ':' || min(payload) FROM backup_fixture")"
[[ "$actual" == "2:restore-verification" ]] || { echo "Restored data did not match the fixture." >&2; exit 1; }
echo "PASS: encrypted backup, checksum verification, archive validation, and isolated restore."
