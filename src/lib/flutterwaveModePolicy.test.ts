import assert from 'node:assert/strict';
import test from 'node:test';
import { flutterwaveModeLabel, isFlutterwaveModeEnabled } from './flutterwaveModePolicy.ts';

test('test mode requires its individual feature flag', () => {
  const env = { FLUTTERWAVE_MODE: 'test' } as NodeJS.ProcessEnv;
  assert.equal(isFlutterwaveModeEnabled('1', env), true);
  assert.equal(isFlutterwaveModeEnabled('0', env), false);
  assert.equal(flutterwaveModeLabel(env), 'test');
});

test('live mode requires both the operation flag and the separate live kill switch', () => {
  const env = { FLUTTERWAVE_MODE: 'live' } as NodeJS.ProcessEnv;
  assert.equal(isFlutterwaveModeEnabled('1', env), false);
  assert.equal(flutterwaveModeLabel(env), 'disabled');
  env.JERRY_FLUTTERWAVE_LIVE_ENABLED = '1';
  assert.equal(isFlutterwaveModeEnabled('1', env), true);
  assert.equal(isFlutterwaveModeEnabled('0', env), false);
  assert.equal(flutterwaveModeLabel(env), 'live');
});

test('unset, malformed and unknown environments fail closed', () => {
  for (const mode of [undefined, '', 'sandbox', 'production']) {
    const env = { FLUTTERWAVE_MODE: mode } as NodeJS.ProcessEnv;
    env.JERRY_FLUTTERWAVE_LIVE_ENABLED = '1';
    assert.equal(isFlutterwaveModeEnabled('1', env), false);
    assert.equal(flutterwaveModeLabel(env), 'disabled');
  }
});
