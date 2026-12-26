import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMigrationFilenameSequence } from './migrationFilenamePolicy.ts';
import { validateMigrationManifest } from './migrationManifest.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../');
const migrationDir = path.join(root, 'drizzle');
const manifestPath = path.join(migrationDir, 'migration-manifest.json');

test('migration manifest exactly inventories SQL files and verifies SHA-256 snapshot bytes', async () => {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    manifestVersion: number;
    algorithm: string;
    baselineCommit: string;
    provenanceNote: string;
    grandfatheredDuplicatePrefixes: Record<string, string[]>;
    migrations: Array<{ filename: string; sha256: string; provenance: string }>;
  };

  assert.equal(manifest.manifestVersion, 1);
  assert.equal(manifest.algorithm, 'SHA-256');
  assert.equal(manifest.migrations.length, 81, 'reviewed canonical migration inventory changed');
  assert.equal(manifest.migrations.at(-1)?.filename, '0089_income_opportunity_qualification_candidates.sql');
  assert.match(manifest.baselineCommit, /^[a-f0-9]{40}$/);
  assert.match(manifest.provenanceNote, /do not prove which migrations were historically executed/i);

  const actualFiles = (await readdir(migrationDir))
    .filter((name) => /^[0-9]{4}_.+[.]sql$/.test(name))
    .sort();
  const manifestFiles = manifest.migrations.map((entry) => entry.filename).sort();
  assert.deepEqual(manifestFiles, actualFiles, 'manifest must include every SQL migration exactly once');
  assert.equal(new Set(manifestFiles).size, manifestFiles.length, 'manifest must not duplicate filenames');
  assert.equal(validateMigrationFilenameSequence(actualFiles), null);
  assert.equal(await validateMigrationManifest(migrationDir), null, 'migration runner preflight must accept the canonical snapshot');
  assert.deepEqual(manifest.grandfatheredDuplicatePrefixes, {
    '0012': ['0012_shared_security_approvals.sql', '0012_wallet_journal_outbox_reviews.sql'],
    '0013': ['0013_emergency_stop_request_idempotency.sql', '0013_shared_rate_limits.sql'],
  });

  for (const entry of manifest.migrations) {
    assert.match(entry.sha256, /^[a-f0-9]{64}$/, entry.filename);
    assert.equal(entry.provenance, 'repository_snapshot', entry.filename);
    const bytes = await readFile(path.join(migrationDir, entry.filename));
    const digest = createHash('sha256').update(bytes).digest('hex');
    assert.equal(digest, entry.sha256, `SHA-256 mismatch for ${entry.filename}`);
  }
});
