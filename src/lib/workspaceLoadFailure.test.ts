import assert from 'node:assert/strict';
import test from 'node:test';
import { describeWorkspaceLoadFailure } from './workspaceLoadFailure';

test('explains that a device Emergency STOP blocks owner workspace loading', () => {
  const message = describeWorkspaceLoadFailure(503, 'Jerry emergency stop is engaged.');
  assert.match(message, /Emergency STOP is engaged on this device/);
  assert.match(message, /public readiness probe may succeed/);
  assert.match(message, /No owner data was loaded/);
});

test('does not classify an unrelated service-unavailable response as Emergency STOP', () => {
  const message = describeWorkspaceLoadFailure(503, 'database unavailable');
  assert.match(message, /owner workspace could not be loaded/);
  assert.doesNotMatch(message, /Emergency STOP is engaged/);
});

test('does not classify a different HTTP status as Emergency STOP', () => {
  const message = describeWorkspaceLoadFailure(401, 'Jerry emergency stop is engaged.');
  assert.match(message, /owner workspace could not be loaded/);
});

test('does not classify an empty response as Emergency STOP', () => {
  const message = describeWorkspaceLoadFailure(0, '');
  assert.match(message, /owner workspace could not be loaded/);
});
