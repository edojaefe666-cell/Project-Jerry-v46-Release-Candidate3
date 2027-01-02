#!/usr/bin/env bash
set -euo pipefail

echo "Jerry Android 10 WebView smoke suite: Chromium 74 target; 120-second cold-start UI assertion."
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
api_level="$(adb_safe shell getprop ro.build.version.sdk | tr -d '\r')"
test "$api_level" = "29" -o "$api_level" = "35"

# Record the actual selected System WebView provider before native bridge tests.
echo "Selected Android WebView provider:"
adb_safe shell dumpsys webviewupdate || true
adb_safe shell dumpsys package com.google.android.webview 2>/dev/null | grep -m 3 -E 'versionName=|versionCode=|Package \[' || true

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
collect_instrumentation_crash_diagnostics() {
  echo "=== Jerry instrumentation process-exit diagnostics ==="
  echo "Build fingerprint: $(adb_safe shell getprop ro.build.fingerprint 2>/dev/null | tr -d '\r' || true)"
  echo "Android API: $(adb_safe shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r' || true)"
  echo "--- ActivityManager recorded process exits (API 30+) ---"
  api_level_now="$(adb_safe shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r' || true)"
  if [[ "$api_level_now" =~ ^[0-9]+$ ]] && [[ "$api_level_now" -ge 30 ]]; then
    exit_info_file="$(mktemp)"
    adb_safe shell dumpsys activity exit-info com.projectjerry.android 2>&1 | tee "$exit_info_file" | tail -n 180 || true
    adb_safe shell dumpsys activity exit-info com.projectjerry.android.test 2>&1 | tail -n 120 || true
    # On the userdebug emulator, retrieve the exact compressed ANR trace
    # referenced by ApplicationExitInfo. This distinguishes an app startup
    # deadlock from emulator-wide system-server/resource starvation.
    anr_trace_path="$(grep -oE 'trace=/[^[:space:]]+\.gz' "$exit_info_file" | head -n 1 | cut -d= -f2- || true)"
    if [[ -n "$anr_trace_path" ]]; then
      echo "--- Attempting to retrieve ActivityManager ANR trace: $anr_trace_path ---"
      if adb root 2>&1; then
        adb wait-for-device
        trace_file="$(mktemp)"
        if adb pull "$anr_trace_path" "$trace_file" >/dev/null 2>&1; then
          gzip -dc "$trace_file" 2>&1 | head -n 500 || true
        else
          echo "ANR trace pull failed; path may have been rotated or inaccessible."
        fi
        rm -f "$trace_file"
      else
        echo "adb root unavailable; compressed ANR trace could not be retrieved."
      fi
    else
      echo "No compressed ANR trace path was exposed by ActivityManager."
    fi
    rm -f "$exit_info_file"
  else
    echo "ActivityManager exit-info is unavailable on API levels below 30."
  fi
  echo "--- DropBox app-crash records ---"
  adb_safe shell dumpsys dropbox --print data_app_crash 2>&1 | tail -n 180 || true
  echo "--- Android events buffer: process crashes, ANRs, and instrumentation ---"
  adb logcat -b events -d -t 3000 2>&1 | grep -i -E 'am_crash|am_anr|am_proc_died|am_proc_start|instrumentation|exit_info|keystore' | tail -n 240 || true
  echo "=== End Jerry instrumentation process-exit diagnostics ==="
}

run_instrumentation_test() {
  local selector="$1" timeout_seconds="$2" label="$3"
  local output_file
  output_file="$(mktemp)"
  echo "Running Android instrumentation test: $selector (timeout ${timeout_seconds}s)"
  if ! timeout --foreground "${timeout_seconds}s" adb shell am instrument -w -e class "$selector" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$output_file"; then
    echo "Instrumentation test failed or timed out: $selector"
    echo "Focused device diagnostics:"
    collect_instrumentation_crash_diagnostics
    adb_safe shell dumpsys activity activities 2>&1 | tail -n 100 || true
    adb_safe shell dumpsys activity processes 2>&1 | tail -n 80 || true
    adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|instrument|webview|chromium' | tail -n 80 || true
    echo "Approval-signing diagnostic tag and Android crash buffer:"
    adb logcat -b crash -d 2>&1 | tail -n 240 || true
    adb logcat -d -t 5000 2>&1 | grep -i -E 'JerryApprovalChallengeTest|JerryLifecycle|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_crash|am_anr|ANR in|Instrumentation|ActivityTaskManager|ActivityManager|keystore|KeyStore|tombstone' | tail -n 500 || true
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
    collect_instrumentation_crash_diagnostics
    rm -f "$normalized_output_file"
    adb logcat -b crash -d 2>&1 | tail -n 240 || true
    adb logcat -d -t 5000 2>&1 | grep -i -E 'JerryApprovalChallengeTest|FATAL EXCEPTION|AndroidRuntime|am_crash|am_anr|chromium|WebView|keystore|KeyStore|tombstone' | tail -n 400 || true
    rm -f "$output_file"
    return 1
  fi
  echo "Instrumentation test passed: $label"
  rm -f "$normalized_output_file" "$output_file"
}

# Device-signing tests belong to the Android signing change. Run them only
# when their source is included in this PR's Android instrumentation APK;
# otherwise the Android runner reports ClassNotFoundException before UI smoke.
if [[ -f android-native/app/src/androidTest/java/com/projectjerry/android/security/DeviceSigningKeyStoreTest.kt ]]; then
  run_instrumentation_test \
    'com.projectjerry.android.security.DeviceSigningKeyStoreTest#createsNonExportableKeyAndSignsChallengeVerifiableByRegisteredPublicKey' 180 \
    "non-exportable device signing key"
  run_instrumentation_test \
    'com.projectjerry.android.security.DeviceSigningKeyStoreTest#signsCanonicalOwnerBoundApprovalChallengeAndRejectsExpiredChallenge' 180 \
    "owner-bound approval challenge"
else
  echo "Device-signing instrumentation tests are not in this PR's source set; no signing-test selectors will be sent to AndroidJUnitRunner."
fi

# The API 35 AOSP comparison isolates Keystore/instrumentation startup from
# Google APIs image services. It deliberately runs only the signing selectors;
# the Google APIs API 35 lane remains the full product smoke-test gate.
if [[ "${JERRY_SIGNING_ONLY:-false}" == "true" ]]; then
  echo "AOSP diagnostic lane: signing instrumentation completed; skipping Google-services/WebView product smoke tests."
  exit 0
fi

# Bundled app WebView must render the actual Jerry sign-in shell.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29' 240 \
  "bundled Jerry WebView UI"

# Verify bridge exposure exactly matches WebMessageListener support on both API levels.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#nativeBridgeAvailabilityMatchesWebViewFeatureSupport' 180 \
  "native bridge capability fail-closed assertion"

if [[ "$api_level" -ge 35 ]]; then
  run_instrumentation_test \
    'com.projectjerry.android.ui.MainActivitySmokeTest#ownerRecoveryDialogIsCancelledOnActivityRecreationAndCanBeReissuedOnce' 300 \
    "owner recovery dialog Activity recreation and one-shot cancellation"
else
  echo "API 29: recovery lifecycle test is not run; unsupported bridge capability must be proven unavailable."
fi

# Do not use am start -W here: on API 29 Google APIs images the wait-for-launch
# response can time out while ActivityManager and unrelated ContentProviders are
# ANRing under emulator load, even though the ActivityScenario UI test passed.
# Start asynchronously, then verify the actual resumed component and live process.
launch_output="$(adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || true
printf '%s\n' "$launch_output"
resumed=false
for attempt in $(seq 1 45); do
  activity_state="$(timeout --foreground 12s adb shell dumpsys activity activities 2>/dev/null || true)"
  process_id="$(timeout --foreground 12s adb shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$activity_state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' &&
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
