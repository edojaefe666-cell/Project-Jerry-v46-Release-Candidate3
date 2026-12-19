import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const verifier = path.join(root, 'scripts/verify-android-apk-upgrade.mjs');
const installed = {
  schemaVersion: 1,
  ownerConfirmed: true,
  capturedAt: '2026-12-19T18:00:00.000Z',
  packageName: 'com.projectjerry.android',
  versionCode: 1,
  versionName: '2.12.2-native-shell',
  certificateSha256: 'aa'.repeat(32),
};

function fixture(t, { certLines = ['aa'.repeat(32)], versionCode = '2', versionName = '2.12.3-native-shell' } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jerry-apk-verifier-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const bin = path.join(directory, 'bin');
  fs.mkdirSync(bin);
  const apk = path.join(directory, 'candidate.apk');
  const identity = path.join(directory, 'installed.json');
  fs.writeFileSync(apk, 'fixture only; fake Android tools never inspect APK bytes');
  fs.writeFileSync(identity, JSON.stringify(installed));

  const analyzer = `#!/usr/bin/env node
const args = process.argv.slice(2);
const command = args[1];
const expectedApk = ${JSON.stringify(apk)};
const values = { 'application-id': 'com.projectjerry.android', 'version-code': ${JSON.stringify(versionCode)}, 'version-name': ${JSON.stringify(versionName)} };
if (args.length !== 3 || args[0] !== 'manifest' || args[2] !== expectedApk || !(command in values)) process.exit(9);
process.stdout.write(String(values[command]) + '\\n');
`;
  const signer = `#!/usr/bin/env node
const certs = ${JSON.stringify(certLines)};
if (process.argv[2] !== 'verify' || process.argv[3] !== '--print-certs') process.exit(8);
certs.forEach((cert, index) => process.stdout.write('Signer #' + (index + 1) + ' certificate SHA-256 digest: ' + cert + '\\n'));
`;
  fs.writeFileSync(path.join(bin, 'apkanalyzer'), analyzer, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'apksigner'), signer, { mode: 0o755 });
  return { directory, bin, apk, identity };
}

function runCli(f, { removeSigner = false } = {}) {
  if (removeSigner) fs.rmSync(path.join(f.bin, 'apksigner'));
  const env = {
    ...process.env,
    PATH: [f.bin, process.env.PATH ?? path.dirname(process.execPath)].join(path.delimiter),
  };
  return spawnSync(process.execPath, [
    verifier, '--candidate', f.apk, '--installed-identity', f.identity,
  ], { encoding: 'utf8', env, timeout: 10000 });
}

test('CLI accepts a matching APK identity using isolated fake Android tools', (t) => {
  const f = fixture(t);
  const result = runCli(f);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /APK identity checks passed/);
  assert.match(result.stdout, /2\.12\.3-native-shell/);
});

test('CLI rejects multiple APK signing certificates', (t) => {
  const f = fixture(t, { certLines: ['aa'.repeat(32), 'bb'.repeat(32)] });
  const result = runCli(f);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /exactly one readable signing certificate/);
});

test('CLI rejects malformed signer certificate output', (t) => {
  const f = fixture(t, { certLines: ['not-a-sha256-fingerprint'] });
  const result = runCli(f);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /exactly one readable signing certificate/);
});

test('CLI fails closed when apksigner is unavailable', (t) => {
  const f = fixture(t);
  const result = runCli(f, { removeSigner: true });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /apksigner|not found|ENOENT/i);
});

test('CLI rejects a nonnumeric candidate version code', (t) => {
  const f = fixture(t, { versionCode: 'not-a-number' });
  const result = runCli(f);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /versionCode/);
});
