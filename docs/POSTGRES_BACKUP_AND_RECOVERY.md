# Jerry PostgreSQL backup and recovery runbook

## Scope and safety

These scripts are manual tools. They are not wired to Render deploys, CI schedules, Android, or live Neon. They do not create cloud resources, change plans, or run migrations. Never point the restore service at the production database.

Use a trusted, isolated machine with PostgreSQL client tools and `age` installed. Protect the machine, temporary directory, libpq service file, and backup destination. Keep the age private identity offline and separately protected from the backup files.

## One-time key setup

Generate an age key pair in a secure environment:

```sh
age-keygen -o jerry-backup-identity.txt
```

Keep `jerry-backup-identity.txt` offline. The public recipient printed by age-keygen is safe to configure as `JERRY_BACKUP_RECIPIENT`. Do not commit either key. Do not place the private identity in GitHub Actions secrets for routine backups.

## PostgreSQL connection file

Create a libpq service file outside the repository, with filesystem permissions restricted to the operator (mode 0600). It should contain a named service such as:

```ini
[jerry_backup]
host=YOUR_DATABASE_HOST
port=5432
dbname=YOUR_DATABASE_NAME
user=YOUR_DATABASE_USER
password=YOUR_DATABASE_PASSWORD
sslmode=verify-full
```

Use the exact TLS mode and CA configuration required by the provider. Do not paste credentials into chat, source files, shell history, or command-line arguments. Set:

```sh
export PGSERVICEFILE=/secure/path/pg_service.conf
export JERRY_BACKUP_PGSERVICE=jerry_backup
export JERRY_BACKUP_RECIPIENT='age1...'
export BACKUP_FILE=/secure/backup-location/jerry-$(date -u +%Y%m%dT%H%M%SZ).dump.age
```

## Create an encrypted backup

Run from the repository root:

```sh
scripts/backup-postgres.sh
```

The script streams a custom-format `pg_dump` directly into age encryption. It writes an encrypted `.age` artifact and a SHA-256 sidecar. It refuses to overwrite either output. The plaintext dump is not written to disk. Store both files in a separate, access-controlled location; the checksum detects corruption but is not an authenticity signature.

For stronger operational security, use a dedicated least-privilege database role with sufficient read access to all required application objects, and verify that row-level security policies do not omit required data from the dump. Record the source project/branch/database identity and backup timestamp in a separate non-secret inventory.

## Restore into a separate empty database

Create a new disposable or recovery database first. Add a second libpq service, for example `[jerry_restore]`, pointing only to that target database. Set:

```sh
export JERRY_RESTORE_PGSERVICE=jerry_restore
export JERRY_RESTORE_IDENTITY_FILE=/offline/secure/location/jerry-backup-identity.txt
export BACKUP_FILE=/secure/backup-location/jerry-YYYYMMDDTHHMMSSZ.dump.age
```

Then run:

```sh
scripts/restore-postgres.sh
```

The script checks the encrypted-file checksum, decrypts and validates the archive, checks that the target contains no user tables/views/sequences, and restores without `--clean` or `--create`. It refuses a non-empty target. Inspect restored row counts and application invariants before considering any recovery complete.

## Automated test

The isolated integration test uses only a disposable local PostgreSQL instance and a temporary age key. CI uses synthetic database credentials and a generated key; it must never receive production Neon credentials or a production private identity.

```sh
scripts/test-database-backup-restore.sh
```

## Important limitations

- This is a logical PostgreSQL dump, not a physical backup or point-in-time recovery system.
- Large databases may need longer timeouts and more storage.
- Database roles, grants, extensions, provider settings, object-storage contents, Firebase data, and Render configuration may require separate recovery procedures. The custom dump excludes ownership and ACLs.
- Neon object-storage files are not included in a PostgreSQL dump; back them up separately before relying on that feature.
- A checksum detects accidental corruption but does not prove who created the backup. Keep backup destination access restricted.
- A successful test with synthetic data is not proof that a live Neon export or production restore has succeeded.
- Do not run against live Neon until the owner explicitly authorizes a specific export, destination, retention period, and cost review. Do not restore into production without separate explicit authorization and a reviewed recovery plan.
