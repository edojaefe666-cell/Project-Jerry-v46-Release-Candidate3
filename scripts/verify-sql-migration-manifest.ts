import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type MigrationProvenance = 'legacy_unverified' | 'legacy_attested' | 'manifest_managed';
export type FindingSeverity = 'warning' | 'error';
export interface MigrationManifestEntry { filename: string; sha256: string; provenance: MigrationProvenance }
export interface MigrationManifest {
  manifestVersion: number;
  algorithm: string;
  baselineCommit: string;
  provenanceNote: string;
  grandfatheredDuplicatePrefixes: Record<string, string[]>;
  migrations: MigrationManifestEntry[];
}
export interface VerificationFinding { code: string; severity: FindingSeverity; message: string; filename?: string }
export interface VerificationReport {
  status: 'PASS' | 'WARN' | 'FAIL' | 'ERROR';
  algorithm: 'SHA-256';
  baselineCommit?: string;
  migrationCount: number;
  findings: VerificationFinding[];
  checked: Array<{ filename: string; sha256: string; provenance: MigrationProvenance }>;
}

const MIGRATION_NAME = /^\d{4}_[A-Za-z0-9][A-Za-z0-9._-]*\.sql$/;
const SHA256 = /^[a-f0-9]{64}$/;
const COMMIT = /^[a-f0-9]{40}$/;
const ALLOWED_PROVENANCE = new Set<MigrationProvenance>(['legacy_unverified', 'legacy_attested', 'manifest_managed']);
const EXPECTED_DUPLICATE_PREFIXES: Record<string, string[]> = {
  '0012': ['0012_shared_security_approvals.sql', '0012_wallet_journal_outbox_reviews.sql'],
  '0013': ['0013_emergency_stop_request_idempotency.sql', '0013_shared_rate_limits.sql'],
};

function finding(code: string, severity: FindingSeverity, message: string, filename?: string): VerificationFinding {
  return filename ? { code, severity, message, filename } : { code, severity, message };
}
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateManifestShape(value: unknown): { manifest?: MigrationManifest; findings: VerificationFinding[] } {
  const findings: VerificationFinding[] = [];
  if (!isRecord(value)) return { findings: [finding('MANIFEST_INVALID', 'error', 'Manifest root must be an object.')] };
  if (value.manifestVersion !== 1) findings.push(finding('MANIFEST_VERSION', 'error', 'manifestVersion must equal 1.'));
  if (value.algorithm !== 'SHA-256') findings.push(finding('MANIFEST_ALGORITHM', 'error', 'algorithm must equal SHA-256.'));
  if (typeof value.baselineCommit !== 'string' || !COMMIT.test(value.baselineCommit)) findings.push(finding('BASELINE_COMMIT_INVALID', 'error', 'baselineCommit must be a 40-character lowercase Git commit SHA.'));
  if (typeof value.provenanceNote !== 'string' || value.provenanceNote.trim().length === 0) findings.push(finding('PROVENANCE_NOTE_MISSING', 'error', 'provenanceNote is required.'));
  if (!isRecord(value.grandfatheredDuplicatePrefixes)) findings.push(finding('DUPLICATE_ALLOWLIST_INVALID', 'error', 'grandfatheredDuplicatePrefixes must be an object.'));
  else {
    const actual = value.grandfatheredDuplicatePrefixes as Record<string, unknown>;
    const manifestNames = Array.isArray(value.migrations)
      ? value.migrations.flatMap((entry) => isRecord(entry) && typeof entry.filename === 'string' ? [entry.filename] : [])
      : [];
    for (const [prefix, expected] of Object.entries(EXPECTED_DUPLICATE_PREFIXES)) {
      if (!manifestNames.some((filename) => filename.startsWith(`${prefix}_`))) continue;
      const got = actual[prefix];
      if (!Array.isArray(got) || JSON.stringify([...got].sort()) !== JSON.stringify([...expected].sort())) {
        findings.push(finding('DUPLICATE_ALLOWLIST_MISMATCH', 'error', `Grandfathered prefix ${prefix} must list exactly its approved filenames.`));
      }
    }
    for (const prefix of Object.keys(actual)) {
      if (!(prefix in EXPECTED_DUPLICATE_PREFIXES)) findings.push(finding('DUPLICATE_ALLOWLIST_EXTRA', 'error', `Unexpected grandfathered prefix ${prefix}.`));
    }
  }
  if (!Array.isArray(value.migrations)) findings.push(finding('MIGRATION_LIST_INVALID', 'error', 'migrations must be an array.'));
  const seen = new Set<string>();
  if (Array.isArray(value.migrations)) {
    for (const [index, raw] of value.migrations.entries()) {
      if (!isRecord(raw)) { findings.push(finding('ENTRY_INVALID', 'error', `Migration entry at index ${index} must be an object.`)); continue; }
      const filename = raw.filename;
      if (typeof filename !== 'string' || !MIGRATION_NAME.test(filename) || filename.includes('/') || filename.includes('\\')) {
        findings.push(finding('FILENAME_INVALID', 'error', `Migration entry at index ${index} has an invalid filename.`)); continue;
      }
      if (seen.has(filename)) findings.push(finding('MANIFEST_DUPLICATE_FILENAME', 'error', 'Manifest contains a duplicate filename.', filename));
      seen.add(filename);
      if (typeof raw.sha256 !== 'string' || !SHA256.test(raw.sha256)) findings.push(finding('CHECKSUM_INVALID', 'error', 'SHA-256 must be 64 lowercase hexadecimal characters.', filename));
      if (typeof raw.provenance !== 'string' || !ALLOWED_PROVENANCE.has(raw.provenance as MigrationProvenance)) {
        findings.push(finding('PROVENANCE_INVALID', 'error', 'Unsupported provenance classification.', filename));
      }
    }
  }
  if (findings.some((item) => item.severity === 'error')) return { findings };
  return { manifest: value as unknown as MigrationManifest, findings };
}

export async function validateMigrationManifest(options: {
  rootDir?: string;
  manifestPath?: string;
} = {}): Promise<VerificationReport> {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const manifestPath = path.resolve(options.manifestPath ?? path.join(rootDir, 'drizzle', 'migration-manifest.json'));
  const findings: VerificationFinding[] = [];
  let rawManifest: unknown;
  try {
    rawManifest = JSON.parse(await readFile(manifestPath, 'utf8')) as unknown;
  } catch (error) {
    return { status: 'ERROR', algorithm: 'SHA-256', migrationCount: 0, findings: [finding('MANIFEST_READ_ERROR', 'error', error instanceof Error ? error.message : 'Unable to read manifest.')], checked: [] };
  }
  const shape = validateManifestShape(rawManifest);
  findings.push(...shape.findings);
  if (!shape.manifest) return { status: 'ERROR', algorithm: 'SHA-256', migrationCount: 0, findings, checked: [] };
  const manifest = shape.manifest;

  const manifestByName = new Map(manifest.migrations.map((entry) => [entry.filename, entry]));
  const diskNames: string[] = [];
  try {
    const dirEntries = await readdir(path.join(rootDir, 'drizzle'), { withFileTypes: true });
    for (const entry of dirEntries) {
      if (!/^\d{4}_.+\.sql$/.test(entry.name)) continue;
      const fullPath = path.join(rootDir, 'drizzle', entry.name);
      const stat = await lstat(fullPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        findings.push(finding('MIGRATION_NOT_REGULAR_FILE', 'error', 'Migration entries must be regular files and must not be symlinks.', entry.name));
        continue;
      }
      diskNames.push(entry.name);
    }
  } catch (error) {
    return { status: 'ERROR', algorithm: 'SHA-256', baselineCommit: manifest.baselineCommit, migrationCount: 0, findings: [...findings, finding('MIGRATION_DIRECTORY_ERROR', 'error', error instanceof Error ? error.message : 'Unable to inspect migration directory.')], checked: [] };
  }

  const diskSet = new Set(diskNames);
  for (const filename of diskNames) if (!manifestByName.has(filename)) findings.push(finding('UNMANIFESTED_MIGRATION', 'error', 'Repository migration is absent from the manifest.', filename));
  for (const filename of manifestByName.keys()) if (!diskSet.has(filename)) findings.push(finding('MISSING_MIGRATION', 'error', 'Manifest migration is absent from the repository.', filename));

  const prefixGroups = new Map<string, string[]>();
  for (const filename of diskNames) {
    const prefix = filename.slice(0, 4);
    prefixGroups.set(prefix, [...(prefixGroups.get(prefix) ?? []), filename]);
  }
  for (const [prefix, names] of prefixGroups) {
    if (names.length < 2) continue;
    const approved = EXPECTED_DUPLICATE_PREFIXES[prefix];
    if (!approved || JSON.stringify([...names].sort()) !== JSON.stringify([...approved].sort())) {
      findings.push(finding('UNAPPROVED_DUPLICATE_PREFIX', 'error', `Prefix ${prefix} contains an unapproved duplicate group: ${names.sort().join(', ')}.`));
    } else {
      findings.push(finding('GRANDFATHERED_DUPLICATE_PREFIX', 'warning', `Existing duplicate prefix ${prefix} is grandfathered; new duplicate prefixes are prohibited.`));
    }
  }
  for (const [prefix, approved] of Object.entries(EXPECTED_DUPLICATE_PREFIXES)) {
    const manifestContainsPrefix = manifest.migrations.some((entry) => entry.filename.startsWith(`${prefix}_`));
    if (!manifestContainsPrefix) continue;
    const actual = prefixGroups.get(prefix) ?? [];
    if (JSON.stringify([...actual].sort()) !== JSON.stringify([...approved].sort())) {
      findings.push(finding('GRANDFATHERED_PREFIX_DRIFT', 'error', `Grandfathered duplicate prefix ${prefix} no longer matches its approved file set.`));
    }
  }

  const checked: VerificationReport['checked'] = [];
  for (const filename of [...diskNames].sort()) {
    const entry = manifestByName.get(filename);
    if (!entry) continue;
    try {
      const bytes = await readFile(path.join(rootDir, 'drizzle', filename));
      const actual = sha256(bytes);
      checked.push({ filename, sha256: actual, provenance: entry.provenance });
      if (actual !== entry.sha256) findings.push(finding('CHECKSUM_MISMATCH', 'error', `Expected ${entry.sha256}; calculated ${actual}.`, filename));
      if (entry.provenance === 'legacy_unverified') findings.push(finding('LEGACY_PROVENANCE_UNVERIFIED', 'warning', 'Checksum anchors this repository snapshot but does not prove historical database execution.', filename));
    } catch (error) {
      findings.push(finding('MIGRATION_READ_ERROR', 'error', error instanceof Error ? error.message : 'Unable to read migration.', filename));
    }
  }

  const hasErrors = findings.some((item) => item.severity === 'error');
  const hasWarnings = findings.some((item) => item.severity === 'warning');
  return {
    status: hasErrors ? 'FAIL' : hasWarnings ? 'WARN' : 'PASS',
    algorithm: 'SHA-256',
    baselineCommit: manifest.baselineCommit,
    migrationCount: checked.length,
    findings: findings.sort((a, b) => a.code.localeCompare(b.code) || (a.filename ?? '').localeCompare(b.filename ?? '')),
    checked,
  };
}

export function formatReport(report: VerificationReport, format: 'json' | 'markdown' = 'markdown'): string {
  if (format === 'json') return JSON.stringify(report, null, 2);
  const lines = [
    '# SQL migration manifest verification',
    '',
    `- Status: **${report.status}**`,
    `- Algorithm: ${report.algorithm}`,
    `- Baseline commit: ${report.baselineCommit ?? 'unavailable'}`,
    `- Migrations checked: ${report.migrationCount}`,
    '',
    '## Findings',
    '',
  ];
  if (report.findings.length === 0) lines.push('No findings.');
  else for (const item of report.findings) lines.push(`- [${item.severity.toUpperCase()}] ${item.code}${item.filename ? ` (${item.filename})` : ''}: ${item.message}`);
  lines.push('', '## Scope limitation', '', 'This report verifies repository files and manifest checksums only. It does not inspect a database, migration ledger, historical execution record, or production schema.', '');
  return lines.join('\n');
}

async function main(): Promise<void> {
  const format = process.argv.includes('--format=json') ? 'json' : 'markdown';
  const report = await validateMigrationManifest();
  process.stdout.write(formatReport(report, format) + '\n');
  if (report.status === 'FAIL') process.exitCode = 1;
  else if (report.status === 'ERROR') process.exitCode = 2;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
