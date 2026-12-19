import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { validateMigrationFilenameSequence } from './migrationFilenamePolicy.ts';

const EXPECTED_DUPLICATE_PREFIXES = {
  '0012': ['0012_shared_security_approvals.sql', '0012_wallet_journal_outbox_reviews.sql'],
  '0013': ['0013_emergency_stop_request_idempotency.sql', '0013_shared_rate_limits.sql'],
};

interface MigrationManifest {
  manifestVersion: number;
  algorithm: string;
  baselineCommit: string;
  provenanceNote: string;
  grandfatheredDuplicatePrefixes: Record<string, string[]>;
  migrations: Array<{ filename: string; sha256: string; provenance: string }>;
}

/** Validate the complete repository migration snapshot before any database write. */
export async function validateMigrationManifest(migrationDirectory: string): Promise<string | null> {
  let manifest: MigrationManifest;
  try {
    manifest = JSON.parse(await readFile(path.join(migrationDirectory, 'migration-manifest.json'), 'utf8')) as MigrationManifest;
  } catch {
    return 'SQL migration manifest is missing or invalid JSON; refusing to apply migrations.';
  }

  if (manifest.manifestVersion !== 1 || manifest.algorithm !== 'SHA-256' ||
      !/^[a-f0-9]{40}$/.test(manifest.baselineCommit) ||
      typeof manifest.provenanceNote !== 'string' ||
      !/do not prove which migrations were historically executed/i.test(manifest.provenanceNote) ||
      JSON.stringify(manifest.grandfatheredDuplicatePrefixes) !== JSON.stringify(EXPECTED_DUPLICATE_PREFIXES) ||
      !Array.isArray(manifest.migrations)) {
    return 'SQL migration manifest metadata or reviewed duplicate-prefix policy is invalid; refusing to apply migrations.';
  }

  const files = (await readdir(migrationDirectory))
    .filter((name) => /^[0-9]{4}_.+[.]sql$/.test(name))
    .sort();
  const sequenceError = validateMigrationFilenameSequence(files);
  if (sequenceError) return sequenceError;

  const entries = manifest.migrations;
  const manifestFiles = entries.map((entry) => entry.filename).sort();
  if (manifestFiles.length !== files.length ||
      new Set(manifestFiles).size !== manifestFiles.length ||
      JSON.stringify(manifestFiles) !== JSON.stringify(files)) {
    return 'SQL migration manifest does not exactly match the migration directory; refusing to apply migrations.';
  }

  for (const entry of entries) {
    if (!/^[0-9]{4}_.+[.]sql$/.test(entry.filename) ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        entry.provenance !== 'repository_snapshot') {
      return `SQL migration manifest entry is invalid for ${entry.filename}; refusing to apply migrations.`;
    }
    const bytes = await readFile(path.join(migrationDirectory, entry.filename));
    const digest = createHash('sha256').update(bytes).digest('hex');
    if (digest !== entry.sha256) {
      return `SQL migration SHA-256 mismatch for ${entry.filename}; refusing to apply migrations.`;
    }
  }
  return null;
}
