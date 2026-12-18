import { validateApkSignerOutput } from './verify-android-connected-release.mjs';

const errors = validateApkSignerOutput({
  output: process.env.JERRY_APKSIGNER_OUTPUT ?? '',
  expectedFingerprint: process.env.JERRY_ANDROID_EXPECTED_CERT_SHA256,
  exitCode: Number(process.env.JERRY_APKSIGNER_EXIT_CODE ?? '0'),
});
if (errors.length) {
  console.error('Android release APK signer verification rejected:');
  for (const error of errors) console.error(` - ${error}`);
  process.exitCode = 1;
} else {
  console.log('Android release APK signer matches the owner-approved certificate fingerprint.');
}
