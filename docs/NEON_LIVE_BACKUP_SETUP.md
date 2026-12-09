# Jerry encrypted Neon live backup setup

This workflow is manual-only. It does not run on a schedule, deploy Render, apply migrations, or restore any database. It streams a PostgreSQL 17 custom dump from the Jerry Neon main branch into age encryption, uploads the encrypted archive and checksum to the existing private `jerry-private-storage` bucket, then downloads both objects and verifies the checksum and byte-for-byte match.

## Required repository Actions secrets

Configure these under GitHub repository Settings → Secrets and variables → Actions:

| Secret | Required value |
|---|---|
| `JERRY_BACKUP_DATABASE_URL` | Neon direct (non-pooler) PostgreSQL connection string for the Jerry main branch, database `neondb`. |
| `JERRY_BACKUP_RECIPIENT` | Public age recipient (starts with `age1`). |
| `JERRY_BACKUP_AWS_ACCESS_KEY_ID` | `token_id` from a dedicated Neon Object Storage credential. |
| `JERRY_BACKUP_AWS_SECRET_ACCESS_KEY` | The matching `s3_secret_access_key`, displayed only once by Neon. |

## Key and credential preparation

1. On a trusted device with age installed, generate a key pair with `age-keygen -o jerry-backup-identity.txt`.
2. Keep `jerry-backup-identity.txt` offline in a separate protected location. Never upload it to GitHub, Render, or Neon.
3. Save only the public `age1...` recipient as the `JERRY_BACKUP_RECIPIENT` Actions secret.
4. In Neon, create a **new dedicated** Object Storage credential on branch `main` with both `storage:read` and `storage:write` scopes. Do not rotate or reuse an existing credential used by another integration.
5. Save its `token_id` and `s3_secret_access_key` directly as the two GitHub Actions secrets above. Never paste either value into chat, an issue, a commit, or a workflow log.
6. Add the direct (not pooled) Neon connection string as `JERRY_BACKUP_DATABASE_URL`. Keep it only in the Actions secret field.

## Run and verify

After this workflow is present on the repository default branch and all four secrets are configured, open Actions → Jerry Encrypted Live Neon Backup → Run workflow. The run uploads only encrypted backup bytes and a SHA-256 sidecar to the private bucket under `backups/live/`. It then downloads the uploaded objects and verifies their checksum and exact bytes. The workflow does not produce a public artifact.

The age private identity is required to decrypt and restore. Restore only into a separate, empty recovery database, never production, and use the reviewed `scripts/restore-postgres.sh` from the release candidate.

## Cost and scope

- The existing Neon private bucket has a 5 GB Free-plan object-storage allowance. Keep total usage within it.
- No Render Cron Job or additional Render service is used. Render Cron Jobs have a documented $1/month minimum, so this manual-only workflow avoids that charge.
- GitHub-hosted runner usage and Neon database/network quotas still apply.
- No recurring schedule, retention deletion, database migration, or production restore is configured.

## Current live state

The Neon `neondb` database currently has no application tables, and the private bucket currently has no objects. The first export will be a baseline of the current database state, not a backup of populated Jerry application data. No live export has yet been performed.
