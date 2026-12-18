#!/usr/bin/env bash
set -euo pipefail

# Bound every ADB invocation so a wedged API 29 emulator cannot hang CI
# beyond the smoke-test step timeout while leaving no useful diagnostics.
adb_safe() {
  timeout --foreground 45s adb "$@"
}

timeout --foreground 180s adb wait-for-device
for attempt in $(seq 1 60); do
  boot_completed="$(adb_safe shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  if [[ "$boot_completed" == "1" ]]; then
    break
  fi
  sleep 2
done

test "$(adb_safe shell getprop sys.boot_completed | tr -d '\r')" = "1"
test "$(adb_safe shell getprop ro.build.version.sdk | tr -d '\r')" = "29"

# Probe the actual Package Manager operation rather than service check,
# which is unreliable on some API 29 Google APIs emulator images.
package_manager_ready=false
for attempt in $(seq 1 90); do
  package_list="$(adb_safe shell cmd package list packages 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$package_list" | grep -q '^package:'; then
    package_manager_ready=true
    echo "Package Manager is responding (attempt $attempt)."
    break
  fi
  echo "Waiting for Package Manager (attempt $attempt/90)..."
  sleep 4
done

if [[ "$package_manager_ready" != "true" ]]; then
  echo "Package Manager did not become ready. Emulator diagnostics:"
  adb_safe devices -l || true
  adb_safe shell getprop sys.boot_completed || true
  adb_safe shell getprop init.svc.bootanim || true
  adb_safe shell service list || true
  adb logcat -d -t 1200 || true
  exit 1
fi

# Require three consecutive healthy package/storage probes. API 29 images can
# briefly list packages while PackageManagerInternal is still unavailable,
# causing PackageInstaller to crash during APK staging.
wait_for_package_manager() {
  local attempt package_list stable=0
  for attempt in $(seq 1 60); do
    package_list="$(adb_safe shell cmd package list packages 2>/dev/null | tr -d '\r' || true)"
    if printf '%s\n' "$package_list" | grep -q '^package:' &&
       adb_safe shell pm path android >/dev/null 2>&1 &&
       adb_safe shell service check settings 2>&1 | grep -q 'found' &&
       adb_safe shell service check activity 2>&1 | grep -q 'found' &&
       adb_safe shell service check mount 2>&1 | grep -q 'found' &&
       adb_safe shell dumpsys mount >/dev/null 2>&1; then
      stable=$((stable + 1))
      if [[ "$stable" -ge 3 ]]; then
        echo "Package Manager and storage services are stable (3 probes; attempt $attempt)."
        return 0
      fi
    else
      stable=0
    fi
    echo "Waiting for stable Package Manager/storage services (attempt $attempt/60)..."
    sleep 5
  done
  echo "Package Manager/storage services did not stabilize; collecting diagnostics."
  adb_safe devices -l || true
  adb_safe shell getprop sys.boot_completed || true
  adb_safe shell service check package || true
  adb_safe shell service check mount || true
  adb_safe shell dumpsys activity services 2>&1 | tail -n 100 || true
  adb logcat -d -t 1200 | grep -i -E 'PackageManager|PackageInstaller|StorageManager|system_server|FATAL EXCEPTION|am_crash' | tail -n 180 || true
  return 1
}

gradle --no-daemon -p android-native :app:assembleDebugAndroidTest
wait_for_package_manager

install_with_retry() {
  local apk="$1" attempt
  for attempt in $(seq 1 5); do
    # Bound adb install itself: API 29 Package Installer can wedge even
    # after Package Manager briefly reports ready. Never let one install
    # consume the entire workflow's smoke-test budget.
    if timeout --foreground 180s adb install -r "$apk"; then
      return 0
    fi
    echo "APK install attempt $attempt failed or timed out; collecting state and waiting for Package Manager."
    adb_safe devices -l || true
    adb_safe shell getprop sys.boot_completed || true
    wait_for_package_manager
    sleep 2
  done
  echo "APK installation failed after five attempts: $apk"
  return 1
}

install_with_retry android-native/app/build/outputs/apk/debug/app-debug.apk
install_with_retry android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
# Run each instrumentation test method in its own process. API 29 emulator
# system_server can become overloaded during the combined crypto suite; method-
# level isolation identifies a single slow/failing test without losing results
# from the remaining native security checks.
run_instrumentation_test() {
  local selector="$1" timeout_seconds="$2" label="$3"
  local output_file
  output_file="$(mktemp)"
  echo "Running Android instrumentation test: $selector (timeout ${timeout_seconds}s)"
  if ! timeout --foreground "${timeout_seconds}s" adb shell am instrument -w -e class "$selector" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$output_file"; then
    echo "Instrumentation test failed or timed out: $selector"
    echo "Focused device diagnostics:"
    adb_safe shell dumpsys activity activities 2>&1 | tail -n 100 || true
    adb_safe shell dumpsys activity processes 2>&1 | tail -n 80 || true
    adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|instrument|webview|chromium' | tail -n 80 || true
    adb logcat -d -t 2400 | grep -i -E 'JerryLifecycle|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR in|Instrumentation|ActivityTaskManager|ActivityManager|keystore|KeyStore' | tail -n 300 || true
    rm -f "$output_file"
    return 1
  fi
  # Android 10's instrumentation runner may emit CRLF/leading whitespace
  # around the JUnit summary. Normalize line endings before checking it.
  normalized_output_file="$(mktemp)"
  tr -d '\r' < "$output_file" > "$normalized_output_file"
  if grep -q 'FAILURES!!!' "$normalized_output_file" ||
     ! grep -Eq '^[[:space:]]*OK \([0-9]+ tests?\)[[:space:]]*$' "$normalized_output_file"; then
    echo "Instrumentation test did not report a complete passing JUnit summary: $selector"
    cat "$normalized_output_file"
    rm -f "$normalized_output_file"
    adb logcat -d -t 1600 | grep -i -E 'FATAL EXCEPTION|AndroidRuntime|chromium|WebView|keystore|KeyStore' | tail -n 220 || true
    rm -f "$output_file"
    return 1
  fi
  echo "Instrumentation test passed: $label"
  rm -f "$normalized_output_file" "$output_file"
}

# Device memory exchange / encrypted-memory security: each method is a
# separately reported test. Never skip a method to make the emulator green.
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#persistsPublicIdentityAcrossStoreInstancesAndDerivesMatchingEcdhSecret' 180 \
  "memory exchange identity and ECDH"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#isolatesDifferentDeviceAliasesAndDetectsTamperedStoredCiphertext' 180 \
  "memory exchange alias isolation and tamper detection"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#unwrapsContextBoundEnvelopeAndPersistsOnlyProtectedDataKey' 180 \
  "context-bound memory-key envelope"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#senderWrapsMemoryKeyForRecipientAndRecipientDecryptsSenderRecord' 180 \
  "sender-to-recipient encrypted memory"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#ownerHeldRecoverySecretRestoresMemoryKeyOnReplacementDevice' 180 \
  "owner-held memory recovery"

# Device signing key / owner approval proof tests.
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceSigningKeyStoreTest#createsNonExportableKeyAndSignsChallengeVerifiableByRegisteredPublicKey' 180 \
  "non-exportable device signing key"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceSigningKeyStoreTest#signsCanonicalOwnerBoundApprovalChallengeAndRejectsExpiredChallenge' 180 \
  "owner-bound approval challenge"

# Bundled app WebView must render the actual Jerry sign-in shell.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29' 240 \
  "bundled Jerry WebView UI"

# Do not use am start -W here: on API 29 Google APIs images the wait-for-launch
# response can time out while ActivityManager and unrelated ContentProviders are
# ANRing under emulator load, even though the ActivityScenario UI test passed.
# Start asynchronously, then verify the actual resumed component and live process.
launch_output="$(adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || true
printf '%s\\n' "$launch_output"
resumed=false
for attempt in $(seq 1 45); do
  activity_state="$(timeout --foreground 12s adb shell dumpsys activity activities 2>/dev/null || true)"
  process_id="$(timeout --foreground 12s adb shell pidof com.projectjerry.android 2>/dev/null | tr -d '\\r' || true)"
  if printf '%s\\n' "$activity_state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' &&
     [[ -n "$process_id" ]]; then
    resumed=true
    echo "Jerry MainActivity is present in ActivityManager and process is running (attempt $attempt): $process_id"
    break
  fi
  echo "Waiting for Jerry MainActivity to become the resumed activity (attempt $attempt/45)..."
  sleep 4
done
if [[ "$resumed" != "true" ]]; then
  echo "Jerry MainActivity did not reach the resumed state. Focused diagnostics:"
  adb_safe shell dumpsys activity activities 2>&1 | tail -n 140 || true
  adb_safe shell dumpsys activity processes 2>&1 | tail -n 100 || true
  adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|webview|chromium' | tail -n 100 || true
  adb logcat -d -t 2400 | grep -i -E 'JerryLifecycle|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR in|ActivityTaskManager|ActivityManager' | tail -n 300 || true
  exit 1
fi
 "$normalized_output_file"; then
    echo "Instrumentation test did not report a complete passing JUnit summary: $selector"
    cat "$output_file"
    adb logcat -d -t 1600 | grep -i -E 'FATAL EXCEPTION|AndroidRuntime|chromium|WebView|keystore|KeyStore' | tail -n 220 || true
    rm -f "$output_file"
    return 1
  fi
  echo "Instrumentation test passed: $label"
  rm -f "$output_file"
}

# Device memory exchange / encrypted-memory security: each method is a
# separately reported test. Never skip a method to make the emulator green.
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#persistsPublicIdentityAcrossStoreInstancesAndDerivesMatchingEcdhSecret' 180 \
  "memory exchange identity and ECDH"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#isolatesDifferentDeviceAliasesAndDetectsTamperedStoredCiphertext' 180 \
  "memory exchange alias isolation and tamper detection"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#unwrapsContextBoundEnvelopeAndPersistsOnlyProtectedDataKey' 180 \
  "context-bound memory-key envelope"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#senderWrapsMemoryKeyForRecipientAndRecipientDecryptsSenderRecord' 180 \
  "sender-to-recipient encrypted memory"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest#ownerHeldRecoverySecretRestoresMemoryKeyOnReplacementDevice' 180 \
  "owner-held memory recovery"

# Device signing key / owner approval proof tests.
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceSigningKeyStoreTest#createsNonExportableKeyAndSignsChallengeVerifiableByRegisteredPublicKey' 180 \
  "non-exportable device signing key"
run_instrumentation_test \
  'com.projectjerry.android.security.DeviceSigningKeyStoreTest#signsCanonicalOwnerBoundApprovalChallengeAndRejectsExpiredChallenge' 180 \
  "owner-bound approval challenge"

# Bundled app WebView must render the actual Jerry sign-in shell.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29' 240 \
  "bundled Jerry WebView UI"

# Do not use am start -W here: on API 29 Google APIs images the wait-for-launch
# response can time out while ActivityManager and unrelated ContentProviders are
# ANRing under emulator load, even though the ActivityScenario UI test passed.
# Start asynchronously, then verify the actual resumed component and live process.
launch_output="$(adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || true
printf '%s\\n' "$launch_output"
resumed=false
for attempt in $(seq 1 45); do
  activity_state="$(timeout --foreground 12s adb shell dumpsys activity activities 2>/dev/null || true)"
  process_id="$(timeout --foreground 12s adb shell pidof com.projectjerry.android 2>/dev/null | tr -d '\\r' || true)"
  if printf '%s\\n' "$activity_state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' &&
     [[ -n "$process_id" ]]; then
    resumed=true
    echo "Jerry MainActivity is present in ActivityManager and process is running (attempt $attempt): $process_id"
    break
  fi
  echo "Waiting for Jerry MainActivity to become the resumed activity (attempt $attempt/45)..."
  sleep 4
done
if [[ "$resumed" != "true" ]]; then
  echo "Jerry MainActivity did not reach the resumed state. Focused diagnostics:"
  adb_safe shell dumpsys activity activities 2>&1 | tail -n 140 || true
  adb_safe shell dumpsys activity processes 2>&1 | tail -n 100 || true
  adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|webview|chromium' | tail -n 100 || true
  adb logcat -d -t 2400 | grep -i -E 'JerryLifecycle|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR in|ActivityTaskManager|ActivityManager' | tail -n 300 || true
  exit 1
fi
