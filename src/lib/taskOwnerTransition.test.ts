import test from 'node:test';
import assert from 'node:assert/strict';
import { isOwnerManagedTaskStatus } from './taskOwnerTransition.ts';

test('owner planning endpoint admits only non-executing lifecycle states', () => {
  for (const status of ['evaluated', 'planned', 'waiting_for_approval', 'blocked', 'cancelled', 'rejected']) {
    assert.equal(isOwnerManagedTaskStatus(status), true, status);
  }
  for (const status of ['discovered', 'authorized', 'queued', 'executing', 'verifying', 'verified', 'completed', 'failed', 'interrupted', 'recovery_required']) {
    assert.equal(isOwnerManagedTaskStatus(status), false, status);
  }
  for (const invalid of [undefined, null, 1, {}, [], 'AUTHORIZED', '']) {
    assert.equal(isOwnerManagedTaskStatus(invalid), false);
  }
});
