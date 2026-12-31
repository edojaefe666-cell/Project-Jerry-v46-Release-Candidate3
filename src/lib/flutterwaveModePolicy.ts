/**
 * Explicit environment gate for Flutterwave operations.
 * Test workflows retain their individual feature flags. Live operations require
 * the same feature flag plus a second, separately configured owner-controlled gate.
 * No operation is started by this policy; callers still require authentication,
 * owner approval and provider evidence.
 */
export function isFlutterwaveModeEnabled(
  featureFlag: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (featureFlag !== '1') return false;
  if (env.FLUTTERWAVE_MODE === 'test') return true;
  if (env.FLUTTERWAVE_MODE === 'live') return env.JERRY_FLUTTERWAVE_LIVE_ENABLED === '1';
  return false;
}

export function flutterwaveModeLabel(env: NodeJS.ProcessEnv = process.env): 'test' | 'live' | 'disabled' {
  if (env.FLUTTERWAVE_MODE === 'test') return 'test';
  if (env.FLUTTERWAVE_MODE === 'live' && env.JERRY_FLUTTERWAVE_LIVE_ENABLED === '1') return 'live';
  return 'disabled';
}
