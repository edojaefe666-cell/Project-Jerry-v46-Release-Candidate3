import test from 'node:test';
import assert from 'node:assert/strict';
import { assessDeviceRevocation } from './deviceRevocationPolicy.ts';

const active = [
  { id: 'registration-a', deviceId: 'device_identifier_a_123' },
  { id: 'registration-b', deviceId: 'device_identifier_b_123' },
];

test('allows revoking a different active device when another recovery device remains', () => {
  assert.equal(assessDeviceRevocation(active, 'registration-b', 'device_identifier_a_123'), 'eligible');
});

test('prevents revoking the final active recovery device', () => {
  assert.equal(assessDeviceRevocation(active.slice(0, 1), 'registration-a', 'other_device_identifier_123'), 'last_active_device');
});

test('rejects missing, pending, or already-revoked targets', () => {
  assert.equal(assessDeviceRevocation(active, 'not-active', 'device_identifier_a_123'), 'target_not_active');
});

test('prevents a device from revoking itself through the other-device flow', () => {
  assert.equal(assessDeviceRevocation(active, 'registration-a', 'device_identifier_a_123'), 'self_revocation');
});


test('rejects a requester revoked after proof admission but before the transaction', () => {
  const requesterAlreadyRevoked = [active[1]];
  assert.equal(
    assessDeviceRevocation(requesterAlreadyRevoked, 'registration-b', 'device_identifier_a_123'),
    'requester_not_active',
  );
});
