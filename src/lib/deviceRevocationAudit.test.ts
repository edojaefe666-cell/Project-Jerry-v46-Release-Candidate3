import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRevocationAuditEntry } from './deviceRevocationAudit.ts';

test('creates a canonical owner-scoped revocation audit event', () => {
  const createdAt = new Date('2026-12-19T12:00:00.000Z');
  const entry = createDeviceRevocationAuditEntry({
    ownerUid: 'owner-a',
    registrationId: 'registration_123456789',
    deviceId: 'device_123456789',
    authorizingDeviceId: 'authorizer_123456789',
    revokedKeyEnvelopeCount: 2,
    previousHash: 'GENESIS',
    createdAt,
  });
  assert.equal(entry.event, 'device.registration.revoked');
  assert.deepEqual(entry.details, {
    authorizingDeviceId: 'authorizer_123456789',
    deviceId: 'device_123456789',
    recordsPreserved: true,
    registrationId: 'registration_123456789',
    revokedKeyEnvelopeCount: 2,
  });
  assert.equal(entry.createdAt.toISOString(), createdAt.toISOString());
  assert.match(entry.entryHash, /^[a-f0-9]{64}$/);
});

test('hash binds the previous event and owner identity', () => {
  const base = {
    registrationId: 'registration_123456789',
    deviceId: 'device_123456789',
    authorizingDeviceId: 'authorizer_123456789',
    revokedKeyEnvelopeCount: 0,
    createdAt: new Date('2026-12-19T12:00:00.000Z'),
  };
  const first = createDeviceRevocationAuditEntry({ ...base, ownerUid: 'owner-a', previousHash: 'GENESIS' });
  const otherOwner = createDeviceRevocationAuditEntry({ ...base, ownerUid: 'owner-b', previousHash: 'GENESIS' });
  const otherPrevious = createDeviceRevocationAuditEntry({ ...base, ownerUid: 'owner-a', previousHash: 'a'.repeat(64) });
  const otherAuthorizer = createDeviceRevocationAuditEntry({ ...base, ownerUid: 'owner-a', authorizingDeviceId: 'different_authorizer_123456', previousHash: 'GENESIS' });
  assert.notEqual(first.entryHash, otherOwner.entryHash);
  assert.notEqual(first.entryHash, otherPrevious.entryHash);
  assert.notEqual(first.entryHash, otherAuthorizer.entryHash);
});

test('rejects invalid audit inputs', () => {
  assert.throws(() => createDeviceRevocationAuditEntry({
    ownerUid: 'owner-a',
    registrationId: 'registration_123456789',
    deviceId: 'device_123456789',
    authorizingDeviceId: 'authorizer_123456789',
    revokedKeyEnvelopeCount: -1,
    previousHash: 'GENESIS',
  }));
});
