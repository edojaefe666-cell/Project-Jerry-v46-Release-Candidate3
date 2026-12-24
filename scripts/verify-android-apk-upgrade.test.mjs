import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUpgradeIdentity } from './verify-android-apk-upgrade.mjs';

const installed = {
  schemaVersion: 1, ownerConfirmed: true, capturedAt: '2026-12-19T18:00:00.000Z',
  packageName: 'com.projectjerry.android', versionCode: 1, versionName: '2.12.2-native-shell',
  certificateSha256: 'aa'.repeat(32),
};
const candidate = {
  packageName: 'com.projectjerry.android', versionCode: 2,
  versionName: '2.12.3-native-shell', certificateSha256: 'aa'.repeat(32),
};

test('accepts matching package, increasing version and same signing certificate', () => {
  assert.deepEqual(validateUpgradeIdentity({ installed, candidate }), []);
});
test('requires explicit owner confirmation and exact identity schema', () => {
  const errors = validateUpgradeIdentity({ installed: { ...installed, ownerConfirmed: false, unexpected: true }, candidate });
  assert.ok(errors.some((x) => x.includes('exactly the documented fields')));
  assert.ok(errors.some((x) => x.includes('ownerConfirmed')));
});
test('rejects package mismatch', () => {
  assert.ok(validateUpgradeIdentity({ installed, candidate: { ...candidate, packageName: 'com.other.app' } }).some((x) => x.includes('packageName')));
});
test('rejects equal or lower version codes', () => {
  for (const versionCode of [1, 0]) assert.ok(validateUpgradeIdentity({ installed, candidate: { ...candidate, versionCode } }).some((x) => x.includes('versionCode')));
});
test('rejects signing certificate mismatch', () => {
  assert.ok(validateUpgradeIdentity({ installed, candidate: { ...candidate, certificateSha256: 'bb'.repeat(32) } }).some((x) => x.includes('does not match')));
});
test('rejects malformed installed and candidate fingerprints', () => {
  const a = validateUpgradeIdentity({ installed: { ...installed, certificateSha256: 'bad' }, candidate });
  assert.ok(a.some((x) => x.includes('Installed certificateSha256')));
  const b = validateUpgradeIdentity({ installed, candidate: { ...candidate, certificateSha256: '' } });
  assert.ok(b.some((x) => x.includes('Candidate signing certificate')));
});
test('rejects invalid or non-owner-confirmed installed identity', () => {
  assert.ok(validateUpgradeIdentity({ installed: null, candidate }).length > 0);
  assert.ok(validateUpgradeIdentity({ installed: { ...installed, capturedAt: 'yesterday' }, candidate }).some((x) => x.includes('canonical UTC ISO timestamp')));
});
test('rejects timezone offsets, impossible dates and noncanonical UTC timestamps', () => {
  for (const capturedAt of [
    '2026-12-19T19:00:00.000+01:00',
    '2026-02-30T18:00:00.000Z',
    '2026-12-19T18:00:00.0000Z',
    '2026-12-19 18:00:00Z',
  ]) {
    assert.ok(
      validateUpgradeIdentity({ installed: { ...installed, capturedAt }, candidate })
        .some((x) => x.includes('canonical UTC ISO timestamp')),
      capturedAt,
    );
  }
});
test('accepts canonical UTC timestamps with or without millisecond precision', () => {
  for (const capturedAt of ['2026-12-19T18:00:00Z', '2026-12-19T18:00:00.000Z']) {
    assert.deepEqual(validateUpgradeIdentity({ installed: { ...installed, capturedAt }, candidate }), []);
  }
});
test('rejects array-shaped candidate identity', () => {
  assert.ok(validateUpgradeIdentity({ installed, candidate: [] }).some((x) => x.includes('Candidate APK identity')));
});
