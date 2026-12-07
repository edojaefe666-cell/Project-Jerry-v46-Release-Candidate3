import test from 'node:test';
import assert from 'node:assert/strict';
import { isCurrentAuthTokenResult } from './authTokenPolicy.ts';

test('accepts the current token result for the active owner', () => {
  assert.equal(isCurrentAuthTokenResult({
    active: true,
    generation: 4,
    currentGeneration: 4,
    expectedUid: 'owner-a',
    currentUid: 'owner-a',
  }), true);
});

test('rejects a token result superseded by a later auth event', () => {
  assert.equal(isCurrentAuthTokenResult({
    active: true,
    generation: 3,
    currentGeneration: 4,
    expectedUid: 'owner-a',
    currentUid: 'owner-a',
  }), false);
});

test('rejects a token result after the observer is disposed', () => {
  assert.equal(isCurrentAuthTokenResult({
    active: false,
    generation: 4,
    currentGeneration: 4,
    expectedUid: 'owner-a',
    currentUid: 'owner-a',
  }), false);
});

test('rejects a token result after the authenticated owner changes', () => {
  assert.equal(isCurrentAuthTokenResult({
    active: true,
    generation: 4,
    currentGeneration: 4,
    expectedUid: 'owner-a',
    currentUid: 'owner-b',
  }), false);
});

test('accepts the current signed-out state only when Firebase is signed out', () => {
  assert.equal(isCurrentAuthTokenResult({
    active: true,
    generation: 5,
    currentGeneration: 5,
    expectedUid: null,
    currentUid: null,
  }), true);
  assert.equal(isCurrentAuthTokenResult({
    active: true,
    generation: 5,
    currentGeneration: 5,
    expectedUid: null,
    currentUid: 'owner-b',
  }), false);
});
