# Read-only database migration audit

Run from the repository root with a supported Node.js runtime:

```sh
node scripts/audit-database-migrations.mjs
```

The command writes:
- `database-migration-coverage-report.md`
- `database-migration-coverage-report.json`

The audit verifies that each SQL file named by `drizzle/migration-manifest.json` exists and matches its declared SHA-256, detects SQL files missing from the manifest, checks duplicate numeric prefixes against the manifest allowlist, and inventories basic table/index DDL against `src/db/schema.ts`.

## Safety boundary

This is static analysis only. It does not connect to PostgreSQL, read credentials, execute SQL, inspect a live migration journal, or apply migrations. A nonzero exit status indicates a static integrity/inventory error; a zero exit status is not proof that the database is healthy or that the migration history is reproducible.

## Review required

Review the generated report alongside the SQL source. In particular:
- Confirm the manifest order against the migration runner's actual ordering and journal behavior.
- Treat every `legacy_unverified` provenance marker as a historical evidence gap.
- Review raw-SQL-managed objects separately from Drizzle declarations.
- Inspect column-level changes, foreign keys, constraints, indexes, triggers, functions, policies, enums, and dynamic SQL manually or with a PostgreSQL-aware parser.
- Compare against a verified database snapshot and migration journal before planning any live migration.

Do not run this audit as a database migration and do not use its output alone to authorize production schema changes.
