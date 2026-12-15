#!/usr/bin/env node
/**
 * Read-only migration inventory and manifest integrity audit.
 *
 * This script never connects to PostgreSQL and never executes SQL.
 * Run from the repository root: node scripts/audit-database-migrations.mjs
 */
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const migrationDir = path.join(root, 'drizzle');
const manifestPath = path.join(migrationDir, 'migration-manifest.json');
const schemaPath = path.join(root, 'src/db/schema.ts');
const errors = [];
const warnings = [];
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const sqlFiles = (await readdir(migrationDir)).filter((name) => name.endsWith('.sql')).sort();
const entries = Array.isArray(manifest.migrations) ? manifest.migrations : [];
const listed = new Set(entries.map((entry) => entry.filename));
const prefixGroups = new Map();
const migrations = [];
const createdTables = new Map();
const alteredTables = new Map();
const schemaText = await readFile(schemaPath, 'utf8');
const ormTables = [...schemaText.matchAll(/pgTable\s*\(\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);

for (const entry of entries) {
  const filename = entry.filename;
  const prefix = /^([0-9]+)_/.exec(filename)?.[1] ?? 'no-prefix';
  prefixGroups.set(prefix, [...(prefixGroups.get(prefix) ?? []), filename]);
  let sql;
  try {
    sql = await readFile(path.join(migrationDir, filename));
  } catch {
    errors.push(`Manifest entry is missing: ${filename}`);
    continue;
  }

  const actualSha256 = createHash('sha256').update(sql).digest('hex');
  const hashMatches = actualSha256 === entry.sha256;
  if (!hashMatches) errors.push(`SHA-256 mismatch: ${filename}`);
  if (entry.provenance === 'legacy_unverified') {
    warnings.push(`Historical execution provenance is unverified: ${filename}`);
  }

  const source = sql.toString('utf8');
  const capture = (regex) => [...source.matchAll(regex)].map((match) => match[1]);
  const creates = [...new Set(capture(/CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(?:public\\.)?["`]?([a-zA-Z_][\\w]*)/gi))];
  const alters = [...new Set(capture(/ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:public\\.)?["`]?([a-zA-Z_][\\w]*)/gi))];
  const drops = [...new Set(capture(/DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:public\\.)?["`]?([a-zA-Z_][\\w]*)/gi))];
  const indexes = capture(/CREATE\\s+(?:UNIQUE\\s+)?INDEX\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?["`]?([a-zA-Z_][\\w]*)/gi);
  for (const table of creates) createdTables.set(table, [...(createdTables.get(table) ?? []), filename]);
  for (const table of alters) alteredTables.set(table, [...(alteredTables.get(table) ?? []), filename]);

  migrations.push({
    filename, prefix, expectedSha256: entry.sha256, actualSha256, hashMatches,
    provenance: entry.provenance ?? 'unspecified',
    createsTables: creates, altersTables: alters, dropsTables: drops,
    createIndexCount: indexes.length,
    containsTransactionControl: /\\b(?:BEGIN|COMMIT)\\b/i.test(source),
    containsConcurrentIndex: /\\bCONCURRENTLY\\b/i.test(source),
  });
}

for (const filename of sqlFiles) {
  if (!listed.has(filename)) errors.push(`SQL migration is not listed in manifest: ${filename}`);
}
for (const [prefix, names] of prefixGroups) {
  if (names.length < 2) continue;
  const allowed = manifest.grandfatheredDuplicatePrefixes?.[prefix] ?? [];
  const exactMatch = names.length === allowed.length && names.every((name) => allowed.includes(name));
  if (!exactMatch) errors.push(`Unexpected duplicate migration prefix ${prefix}: ${names.join(', ')}`);
  else warnings.push(`Grandfathered duplicate prefix ${prefix}: ${names.join(', ')}`);
}

const created = [...createdTables.keys()].sort();
const ormSet = new Set(ormTables);
const report = {
  generatedAt: new Date().toISOString(),
  auditMode: 'read-only-static-analysis-no-database-connection-no-sql-execution',
  baselineCommit: manifest.baselineCommit ?? null,
  manifestVersion: manifest.manifestVersion ?? null,
  algorithm: manifest.algorithm ?? null,
  summary: {
    manifestEntries: entries.length, sqlFilesFound: sqlFiles.length,
    successfullyInspected: migrations.length, hashMismatches: migrations.filter((item) => !item.hashMatches).length,
    ormTableDeclarations: ormTables.length, migrationCreatedTables: created.length,
    createdTablesWithoutDrizzleDeclaration: created.filter((name) => !ormSet.has(name)),
    ormTablesNotCreatedByListedMigrations: ormTables.filter((name) => !createdTables.has(name)),
    errors: errors.length, warnings: warnings.length,
  },
  migrationOrder: migrations.map(({ filename, prefix, provenance }) => ({ filename, prefix, provenance })),
  migrations,
  tableCoverage: {
    ormTables: ormTables.sort(),
    migrationCreatedTables: created,
    createdTableSources: Object.fromEntries([...createdTables.entries()].sort()),
    alteredTableSources: Object.fromEntries([...alteredTables.entries()].sort()),
  },
  errors, warnings,
  limitations: [
    'Static SQL pattern matching is an inventory aid, not a PostgreSQL parser.',
    'Dynamic SQL, conditional DDL, views, functions, triggers, policies, enums, extensions, and indirect dependencies may require manual review.',
    'Tables created by raw SQL but absent from Drizzle are candidates for intentional SQL-managed objects, not automatically defects.',
    'No live database schema, migration journal, applied migration checksum, or historical execution record is inspected.',
    'Manifest order is reported as authored; this script does not infer a safe execution order from numeric prefixes.',
  ],
};

const jsonPath = path.join(root, 'database-migration-coverage-report.json');
const markdownPath = path.join(root, 'database-migration-coverage-report.md');
await writeFile(jsonPath, JSON.stringify(report, null, 2) + '\n');
const md = [
  '# Database migration coverage audit',
  '',
  '> Generated by `scripts/audit-database-migrations.mjs`. Static/read-only only; no database connection or SQL execution.',
  '',
  '## Summary',
  '',
  ...Object.entries(report.summary).map(([key, value]) => `- **${key}:** ${Array.isArray(value) ? value.join(', ') : value}`),
  '',
  '## Errors',
  '',
  ...(errors.length ? errors.map((item) => `- ${item}`) : ['- None detected by the static checks.']),
  '',
  '## Warnings',
  '',
  ...(warnings.length ? warnings.map((item) => `- ${item}`) : ['- None.']),
  '',
  '## Migration inventory',
  '',
  '| Migration | Prefix | Provenance | SHA-256 |',
  '|---|---:|---|---|',
  ...migrations.map((item) => `| ${item.filename} | ${item.prefix} | ${item.provenance} | ${item.hashMatches ? 'match' : 'MISMATCH'} |`),
  '',
  '## Limitations and manual follow-up',
  '',
  ...report.limitations.map((item) => `- ${item}`),
  '',
  'Do not apply migrations to a live database based on this report alone.',
  '',
].join('\n');
await writeFile(markdownPath, md);
console.log(JSON.stringify({ jsonPath, markdownPath, summary: report.summary }, null, 2));
if (errors.length) process.exitCode = 1;
