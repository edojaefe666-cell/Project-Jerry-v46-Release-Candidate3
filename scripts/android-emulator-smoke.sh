#!/usr/bin/env bash
set -euo pipefail

echo "Jerry Android WebView smoke suite: Chromium 74 target; 120-second cold-start UI assertion."
# Linux provides timeout; macOS provides gtimeout after Homebrew coreutils is installed.
TIMEOUT_BIN="$(command -v timeout || command -v gtimeout || true)"
if [[ -z "$TIMEOUT_BIN" ]]; then
  echo "Missing GNU timeout. Install coreutils (gtimeout) before running emulator smoke tests."
  exit 127
fi
run_with_timeout() {
  "$TIMEOUT_BIN" --foreground "$@"
}
# Bound every ADB invocation so a wedged API 29 emulator cannot hang CI
# beyond the smoke-test step timeout while leaving no useful diagnostics.
adb_safe() {
  run_with_timeout 45s adb "$@"
}

run_with_timeout 180s adb wait-for-device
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
    if run_with_timeout 180s adb install -r "$apk"; then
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
# Preserve full emulator state before teardown when an instrumentation selector fails.
capture_instrumentation_diagnostics() {
  local label="$1"
  local out_dir="${RUNNER_TEMP:-/tmp}/jerry-android-diagnostics"
  mkdir -p "$out_dir"
  {
    echo "=== selector: $label ==="
    echo "=== devices ==="
    adb_safe devices -l || true
    echo "=== system properties ==="
    adb_safe shell getprop || true
    echo "=== activity instrumentation ==="
    adb_safe shell dumpsys activity instrumentation 2>&1 || true
    echo "=== activity processes ==="
    adb_safe shell dumpsys activity processes 2>&1 || true
    echo "=== package instrumentation ==="
    adb_safe shell dumpsys package com.projectjerry.android.test 2>&1 || true
    echo "=== crash and ANR records ==="
    for tag in data_app_crash data_app_native_crash system_app_crash system_server_crash data_app_anr; do
      echo "--- $tag ---"
      adb_safe shell dumpsys dropbox --print "$tag" 2>&1 | tail -n 500 || true
    done
    echo "=== tombstones ==="
    adb_safe shell ls -lt /data/tombstones 2>&1 || true
    echo "=== complete logcat (all buffers) ==="
    adb logcat -b all -d -t 6000 2>&1 || true
  } > "$out_dir/$label.txt"
  echo "Saved emulator diagnostics: $out_dir/$label.txt"
  tail -n 240 "$out_dir/$label.txt" || true
}

# Run each instrumentation test method in its own process. API 29 emulator
# system_server can become overloaded during the combined crypto suite; method-
# level isolation identifies a single slow/failing test without losing results
# from the remaining native security checks.
run_instrumentation_test() {
  local selector="$1" timeout_seconds="$2" label="$3"
  local output_file
  output_file="$(mktemp)"
  echo "Running Android instrumentation test: $selector (timeout ${timeout_seconds}s)"
  if ! run_with_timeout "${timeout_seconds}s" adb shell am instrument -w -e class "$selector" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$output_file"; then
    echo "Instrumentation test failed or timed out: $selector"
    capture_instrumentation_diagnostics "$label"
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
    echo "Instrumentation process and app process state:"
    adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|instrument|androidx|keystore' | tail -n 120 || true
    adb_safe shell dumpsys activity exit-info com.projectjerry.android 2>&1 | tail -n 160 || true
    adb_safe shell dumpsys activity exit-info com.projectjerry.android.test 2>&1 | tail -n 160 || true
    echo "Keystore service state after incomplete instrumentation:"
    adb_safe shell dumpsys keystore2 2>&1 | tail -n 200 || true
    echo "Recent tombstone inventory:"
    adb_safe shell ls -lt /data/tombstones 2>&1 | head -n 60 || true
    echo "Relevant system events:"
    adb logcat -b all -d -t 5000 2>&1 | grep -i -E 'FATAL EXCEPTION|AndroidRuntime|am_crash|am_anr|ANR in|lmkd|lowmemory|SIGKILL|SIGSEGV|SIGABRT|tombstone|crash_dump|process.*died|has died|Killing .*jerry|keystore2|KeyMint|KeyStore|watchdog|instrumentation' | tail -n 600 || true
    capture_instrumentation_diagnostics "$label"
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

# Bundled app WebView must render the actual Jerry sign-in shell.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29' 240 \
  "bundled Jerry WebView UI"

# Verify bridge exposure exactly matches WebMessageListener support on both API levels.
run_instrumentation_test \
  'com.projectjerry.android.ui.MainActivitySmokeTest#nativeBridgeAvailabilityMatchesWebViewFeatureSupport' 180 \
  "native bridge capability fail-closed assertion"

if [[ "$api_level" -ge 35 ]]; then
  # Several instrumentation suites run before the API 35 lifecycle test.
  # Keep the virtual display awake and dismiss transient keyguard so
  # ActivityManager can grant real window focus. The test still requires
  # hasWindowFocus(); this only stabilizes emulator power state.
  adb_safe shell settings put system screen_off_timeout 1800000
  adb_safe shell settings put global stay_on_while_plugged_in 3
  adb_safe shell input keyevent KEYCODE_WAKEUP
  adb_safe shell wm dismiss-keyguard || true
  adb_safe shell input keyevent 82
  sleep 2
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
  activity_state="$(run_with_timeout 12s adb shell dumpsys activity activities 2>/dev/null || true)"
  process_id="$(run_with_timeout 12s adb shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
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
