import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

async function collectJsonFiles(directory) {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJsonFiles(absolute));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) files.push(absolute);
  }
  return files;
}

test('public assets do not ship unverified financial report or ledger fixtures', async () => {
  const publicRoot = path.resolve(process.cwd(), 'public');
  const jsonFiles = await collectJsonFiles(publicRoot);

  for (const file of jsonFiles) {
    const document = JSON.parse(await fs.readFile(file, 'utf8'));
    const isFinancialFixture = Boolean(
      document &&
      typeof document === 'object' &&
      (
        'unifiedBalanceUsd' in document ||
        'builtInBalanceUsd' in document ||
        'externalBalanceUsd' in document ||
        'monthlyNetProfitUsd' in document ||
        (Array.isArray(document.assets) && Array.isArray(document.transactions))
      )
    );
    assert.equal(
      isFinancialFixture,
      false,
      `Unverified financial report data must not be shipped as a public asset: ${path.relative(publicRoot, file)}`
    );
  }
});
