import test from 'node:test';
import assert from 'node:assert/strict';
import { isOwnerLifecycleCurrent } from './ownerLifecycle.ts';

test('accepts a response only for the same generation and authenticated owner', () => {
  const request = { generation: 4, ownerUid: 'owner-a' };
  assert.equal(isOwnerLifecycleCurrent(request, 4, 'owner-a', 'owner-a'), true);
});

test('rejects a late response after the component lifecycle changes', () => {
  const request = { generation: 4, ownerUid: 'owner-a' };
  assert.equal(isOwnerLifecycleCurrent(request, 5, 'owner-a', 'owner-a'), false);
});

test('rejects a late response after the signed-in owner changes', () => {
  const request = { generation: 4, ownerUid: 'owner-a' };
  assert.equal(isOwnerLifecycleCurrent(request, 4, 'owner-b', 'owner-b'), false);
});

test('rejects a response while Firebase identity no longer matches the captured owner', () => {
  const request = { generation: 4, ownerUid: 'owner-a' };
  assert.equal(isOwnerLifecycleCurrent(request, 4, 'owner-a', 'owner-b'), false);
});

test('supports an unauthenticated initial device-list request without crossing identities', () => {
  const request = { generation: 1, ownerUid: null };
  assert.equal(isOwnerLifecycleCurrent(request, 1, null, null), true);
  assert.equal(isOwnerLifecycleCurrent(request, 1, null, 'owner-a'), false);
});
