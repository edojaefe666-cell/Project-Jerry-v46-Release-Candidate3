import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { validateMigrationManifest } from './verify-sql-migration-manifest.ts';

const baselineCommit = 'a'.repeat(40);
const hash = (value: string) => createHash('sha256').update(Buffer.from(value, 'utf8')).digest('hex');

async function fixture(files: Record<string, string>, options: {
  provenance?: 'legacy_unverified' | 'legacy_attested' | 'manifest_managed';
  duplicateAllowlist?: Record<string, string[]>;
} = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'jerry-migration-manifest-'));
  await mkdir(path.join(root, 'drizzle'));
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(root, 'drizzle', name), content, 'utf8');
  const migrations = Object.entries(files).map(([filename, content]) => ({
    filename, sha256: hash(content), provenance: options.provenance ?? 'manifest_managed',
  }));
  const manifest = {
    manifestVersion: 1,
    algorithm: 'SHA-256',
    baselineCommit,
    provenanceNote: 'Test fixture only.',
    grandfatheredDuplicatePrefixes: options.duplicateAllowlist ?? {},
    migrations,
  };
  const manifestPath = path.join(root, 'drizzle', 'migration-manifest.json');
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return { root, manifestPath, manifest };
}
async function cleanup(root: string) { await rm(root, { recursive: true, force: true }); }

test('accepts a valid manifest-managed inventory', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;\n', '0002_second.sql': 'SELECT 2;\n' });
  try {
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'PASS');
    assert.equal(report.migrationCount, 2);
  } finally { await cleanup(f.root); }
});

test('warns rather than claiming historical provenance for legacy entries', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;\n' }, { provenance: 'legacy_unverified' });
  try {
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'WARN');
    assert.ok(report.findings.some((item) => item.code === 'LEGACY_PROVENANCE_UNVERIFIED'));
  } finally { await cleanup(f.root); }
});

test('fails when a migration checksum changes', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;\n' });
  try {
    await writeFile(path.join(f.root, 'drizzle', '0001_first.sql'), 'SELECT 9;\n');
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'FAIL');
    assert.ok(report.findings.some((item) => item.code === 'CHECKSUM_MISMATCH'));
  } finally { await cleanup(f.root); }
});

test('fails for unmanifested and missing migration files', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;\n' });
  try {
    await writeFile(path.join(f.root, 'drizzle', '0002_extra.sql'), 'SELECT 2;\n');
    await rm(path.join(f.root, 'drizzle', '0001_first.sql'));
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.ok(report.findings.some((item) => item.code === 'UNMANIFESTED_MIGRATION'));
    assert.ok(report.findings.some((item) => item.code === 'MISSING_MIGRATION'));
    assert.equal(report.status, 'FAIL');
  } finally { await cleanup(f.root); }
});

test('rejects newly introduced duplicate numeric prefixes', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;', '0001_second.sql': 'SELECT 2;' });
  try {
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.ok(report.findings.some((item) => item.code === 'UNAPPROVED_DUPLICATE_PREFIX'));
    assert.equal(report.status, 'FAIL');
  } finally { await cleanup(f.root); }
});

test('requires exact approved grandfathered duplicate groups', async () => {
  const files = {
    '0012_shared_security_approvals.sql': 'SELECT 1;',
    '0012_wallet_journal_outbox_reviews.sql': 'SELECT 2;',
    '0013_emergency_stop_request_idempotency.sql': 'SELECT 3;',
    '0013_shared_rate_limits.sql': 'SELECT 4;',
  };
  const allowlist = {
    '0012': ['0012_shared_security_approvals.sql', '0012_wallet_journal_outbox_reviews.sql'],
    '0013': ['0013_emergency_stop_request_idempotency.sql', '0013_shared_rate_limits.sql'],
  };
  const f = await fixture(files, { duplicateAllowlist: allowlist });
  try {
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'WARN');
    assert.equal(report.findings.filter((item) => item.code === 'GRANDFATHERED_DUPLICATE_PREFIX').length, 2);
  } finally { await cleanup(f.root); }
});

test('rejects malformed manifest path traversal entries', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;' });
  try {
    const manifest = f.manifest as { migrations: Array<Record<string, unknown>> };
    manifest.migrations[0].filename = '../outside.sql';
    await writeFile(f.manifestPath, JSON.stringify(manifest));
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'ERROR');
    assert.ok(report.findings.some((item) => item.code === 'FILENAME_INVALID'));
  } finally { await cleanup(f.root); }
});

test('rejects symlinked migration files', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;' });
  try {
    await rm(path.join(f.root, 'drizzle', '0001_first.sql'));
    const target = path.join(f.root, 'outside.sql');
    await writeFile(target, 'SELECT 1;');
    await symlink(target, path.join(f.root, 'drizzle', '0001_first.sql'));
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'FAIL');
    assert.ok(report.findings.some((item) => item.code === 'MIGRATION_NOT_REGULAR_FILE'));
  } finally { await cleanup(f.root); }
});

test('fails closed on an invalid manifest version', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;' });
  try {
    const manifest = f.manifest as { manifestVersion: number };
    manifest.manifestVersion = 99;
    await writeFile(f.manifestPath, JSON.stringify(manifest));
    const report = await validateMigrationManifest({ rootDir: f.root });
    assert.equal(report.status, 'ERROR');
    assert.ok(report.findings.some((item) => item.code === 'MANIFEST_VERSION'));
  } finally { await cleanup(f.root); }
});

test('does not modify repository files while validating', async () => {
  const f = await fixture({ '0001_first.sql': 'SELECT 1;\n' });
  try {
    const before = await readFile(path.join(f.root, 'drizzle', '0001_first.sql'), 'utf8');
    await validateMigrationManifest({ rootDir: f.root });
    const after = await readFile(path.join(f.root, 'drizzle', '0001_first.sql'), 'utf8');
    assert.equal(after, before);
  } finally { await cleanup(f.root); }
});
