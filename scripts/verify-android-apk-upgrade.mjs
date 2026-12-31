import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const IDENTITY_KEYS = ['schemaVersion', 'ownerConfirmed', 'capturedAt', 'packageName', 'versionCode', 'versionName', 'certificateSha256'];

function fingerprint(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.replaceAll(':', '').replaceAll(/\s/g, '').toLowerCase();
  return /^[a-f0-9]{64}$/.test(normalized) ? normalized : null;
}

function isCanonicalUtcTimestamp(value) {
  if (typeof value !== 'string' || !value.endsWith('Z')) return false;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return false;
  const canonical = new Date(parsed).toISOString();
  return value === canonical || value === canonical.replace('.000Z', 'Z');
}

export function validateUpgradeIdentity({ installed, candidate }) {
  const errors = [];
  if (!installed || typeof installed !== 'object' || Array.isArray(installed)) {
    return ['Installed APK identity record must be an owner-confirmed JSON object.'];
  }
  const keys = Object.keys(installed).sort();
  if (keys.length !== IDENTITY_KEYS.length || IDENTITY_KEYS.some((key) => !keys.includes(key))) {
    errors.push('Installed identity must contain exactly the documented fields.');
  }
  if (installed.schemaVersion !== 1 || installed.ownerConfirmed !== true) {
    errors.push('Installed identity requires schemaVersion 1 and ownerConfirmed true.');
  }
  if (!isCanonicalUtcTimestamp(installed.capturedAt)) {
    errors.push('Installed identity capturedAt must be a canonical UTC ISO timestamp.');
  }
  if (typeof installed.packageName !== 'string' || !installed.packageName.trim()) errors.push('Installed packageName is required.');
  if (!Number.isSafeInteger(installed.versionCode) || installed.versionCode < 1) errors.push('Installed versionCode must be a positive safe integer.');
  if (typeof installed.versionName !== 'string' || !installed.versionName.trim()) errors.push('Installed versionName is required.');
  const oldCert = fingerprint(installed.certificateSha256);
  if (!oldCert) errors.push('Installed certificateSha256 must be a 64-character SHA-256 fingerprint.');

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [...errors, 'Candidate APK identity could not be read.'];
  if (typeof candidate.packageName !== 'string' || !candidate.packageName.trim()) errors.push('Candidate packageName is missing.');
  else if (candidate.packageName !== installed.packageName) errors.push('Candidate packageName differs from installed packageName.');
  if (!Number.isSafeInteger(candidate.versionCode) || candidate.versionCode < 1) errors.push('Candidate versionCode must be a positive safe integer.');
  else if (Number.isSafeInteger(installed.versionCode) && candidate.versionCode <= installed.versionCode) errors.push('Candidate versionCode must be greater than installed versionCode.');
  if (typeof candidate.versionName !== 'string' || !candidate.versionName.trim()) errors.push('Candidate versionName is missing.');
  const newCert = fingerprint(candidate.certificateSha256);
  if (!newCert) errors.push('Candidate signing certificate fingerprint is missing or malformed.');
  else if (oldCert && newCert !== oldCert) errors.push('Candidate signing certificate does not match installed certificate.');
  return errors;
}

function readCandidate(apk) {
  const run = (command, args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000, maxBuffer: 1048576 }).trim();
  const packageName = run('apkanalyzer', ['manifest', 'application-id', apk]);
  const versionCode = Number(run('apkanalyzer', ['manifest', 'version-code', apk]));
  const versionName = run('apkanalyzer', ['manifest', 'version-name', apk]);
  const output = run('apksigner', ['verify', '--print-certs', apk]);
  const certs = [...output.matchAll(/Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9:]+)/g)].map((m) => fingerprint(m[1]));
  if (certs.length !== 1 || !certs[0]) throw new Error('Candidate APK must have exactly one readable signing certificate.');
  return { packageName, versionCode, versionName, certificateSha256: certs[0] };
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 4 || args[0] !== '--candidate' || args[2] !== '--installed-identity') {
    throw new Error('Usage: node scripts/verify-android-apk-upgrade.mjs --candidate <release.apk> --installed-identity <owner-confirmed.json>');
  }
  const apk = path.resolve(args[1]);
  const identityFile = path.resolve(args[3]);
  if (!fs.existsSync(apk) || !fs.statSync(apk).isFile()) throw new Error('Candidate APK file does not exist.');
  const installed = JSON.parse(fs.readFileSync(identityFile, 'utf8'));
  const candidate = readCandidate(apk);
  const errors = validateUpgradeIdentity({ installed, candidate });
  if (errors.length) {
    console.error('APK in-place upgrade compatibility rejected:');
    for (const error of errors) console.error(' - ' + error);
    process.exitCode = 1;
    return;
  }
  console.log('APK identity checks passed: package matches, versionCode increases, signing certificate matches.');
  console.log('Candidate: ' + candidate.packageName + ' ' + candidate.versionName + ' (versionCode ' + candidate.versionCode + ')');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) {
    console.error(error instanceof Error ? error.message : 'APK identity verification failed.');
    process.exitCode = 1;
  }
}
