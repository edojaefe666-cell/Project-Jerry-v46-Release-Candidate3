#!/usr/bin/env bash
set -euo pipefail

# The debug and androidTest APKs are built before the emulator starts. Avoid
# competing Gradle compilation with Android 10 system services during tests.
adb_safe() {
  timeout --foreground 45s adb "$@"
}

DIAG_DIR="${JERRY_ANDROID_DIAGNOSTICS_DIR:-android-native/diagnostics}"
mkdir -p "$DIAG_DIR"

collect_android_diagnostics() {
  local exit_code=$?
  set +e
  {
    echo "exit_code=$exit_code"
    date -u
    echo "--- adb devices ---"
    adb_safe devices -l
    echo "--- emulator properties ---"
    adb_safe shell getprop
    echo "--- package/process state ---"
    adb_safe shell pm list packages
    adb_safe shell ps -A
    echo "--- activity state ---"
    adb_safe shell dumpsys activity activities
    echo "--- instrumentation registry ---"
    adb_safe shell pm list instrumentation
  } > "$DIAG_DIR/emulator-state.txt" 2>&1
  adb logcat -d -t 5000 > "$DIAG_DIR/logcat-full.txt" 2>&1
  adb logcat -d -t 5000 | grep -i -E 'instrument|AndroidJUnitRunner|TestRunner|ActivityManager|PackageManager|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|keystore|KeyStore|system_server|cr_.*renderer' > "$DIAG_DIR/logcat-focused.txt" 2>&1
  echo "Android smoke script exit code: $exit_code" > "$DIAG_DIR/exit-status.txt"
}
trap collect_android_diagnostics EXIT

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

# Android 10's Google APIs emulator image can crash system_server in
# WifiClientModeImpl when its simulated cellular radio returns null cell info.
# These acceptance checks cover bundled UI rendering and local keystore/STOP
# persistence; they do not require network access. Keep Wi-Fi disabled so the
# emulator OS remains stable and the tests exercise Jerry rather than radio code.
adb_safe shell svc wifi disable
wifi_state="$(adb_safe shell settings get global wifi_on | tr -d '\r')"
echo "Android 10 emulator Wi-Fi state after isolation: $wifi_state"
if [[ "$wifi_state" != "0" ]]; then
  echo "Could not disable emulator Wi-Fi before offline acceptance tests."
  exit 1
fi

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

wait_for_package_manager() {
  local attempt package_list
  for attempt in $(seq 1 60); do
    package_list="$(adb_safe shell cmd package list packages 2>/dev/null | tr -d '\r' || true)"
    if printf '%s\n' "$package_list" | grep -q '^package:' &&
       adb_safe shell pm path android >/dev/null 2>&1; then
      echo "Package Manager is ready (attempt $attempt)."
      return 0
    fi
    echo "Waiting for Package Manager after emulator activity (attempt $attempt/60)..."
    sleep 3
  done
  echo "Package Manager is unavailable; collecting focused diagnostics."
  adb_safe devices -l || true
  adb_safe shell getprop sys.boot_completed || true
  adb_safe shell service check package || true
  adb logcat -d -t 500 | grep -i -E 'PackageManager|system_server|FATAL EXCEPTION|am_crash' | tail -n 100 || true
  return 1
}

wait_for_package_manager

# Force a fresh instrumentation compile and verify the encrypted-memory tests
# are actually present in the APK; a successful Gradle task alone is not enough.
gradle --no-daemon --rerun-tasks -p android-native :app:assembleDebugAndroidTest
test_apk="android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk"
test -s "$test_apk"
if ! unzip -p "$test_apk" 'classes*.dex' | grep -aF 'DeviceMemoryExchangeKeyStoreTest' >/dev/null; then
  echo "The AndroidTest APK is missing DeviceMemoryExchangeKeyStoreTest."
  unzip -l "$test_apk" || true
  exit 1
fi

install_with_retry() {
  local apk="$1" attempt
  for attempt in $(seq 1 5); do
    if timeout --foreground 90s adb install -r "$apk"; then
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

echo "Registered Android instrumentation packages:"
adb_safe shell pm list instrumentation

# Run each Android acceptance test independently. MainActivitySmokeTest contains
# two ActivityScenario tests, while the previous class-level timeout provided one
# 180-second budget for both. Separate invocations retain every assertion while
# giving each scenario its own
# bounded timeout and independently attributable diagnostics.
instrumentation_tests=(
  "com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest"
  "com.projectjerry.android.security.DeviceSigningKeyStoreTest"
  "com.projectjerry.android.security.EncryptedEmergencyStopStoreTest"
  "com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29"
  "com.projectjerry.android.ui.MainActivitySmokeTest#nativeEmergencyStopPersistsAcrossActivityRestart"
)
smoke_failed=0
for test_target in "${instrumentation_tests[@]}"; do
  instrumentation_log="$DIAG_DIR/instrumentation-$(echo "$test_target" | tr '.#' '--').log"
  echo "Running Android instrumentation test: $test_target"
  if ! timeout --foreground 300s adb shell am instrument -w -e class "$test_target" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$instrumentation_log"; then
    echo "Android instrumentation failed or timed out for $test_target."
    smoke_failed=1
    cat "$instrumentation_log"
    echo "Focused emulator and application diagnostics:"
    adb_safe devices -l || true
    adb_safe shell pm list instrumentation || true
    adb_safe shell dumpsys activity activities || true
    adb_safe shell ps -A | grep -i -E 'instrument|projectjerry|test' || true
    adb logcat -d -t 2400 | grep -i -E 'instrument|AndroidJUnitRunner|TestRunner|ActivityManager|PackageManager|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|keystore|KeyStore|system_server|cr_.*renderer' | tail -n 300 || true
    continue
  fi
  instrumentation_output="$(cat "$instrumentation_log")"
  if printf '%s\n' "$instrumentation_output" | grep -q 'FAILURES!!!'; then
    echo "Android instrumentation reported failures in $test_target."
    smoke_failed=1
    adb logcat -d -t 2400 | grep -i -E 'instrument|AndroidJUnitRunner|TestRunner|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|keystore|KeyStore|cr_.*renderer' | tail -n 240 || true
    continue
  fi
  if ! printf '%s\n' "$instrumentation_output" | grep -Eq '^OK \([0-9]+ tests?\)$'; then
    echo "Android instrumentation did not report a complete passing summary for $test_target."
    smoke_failed=1
    echo "$instrumentation_output"
    continue
  fi
done

# Android 10 emulators can take longer than ActivityManager's -W wait budget
# even when the activity eventually resumes and its bundled WebView page loads.
# Verify launch, process, resumed activity, and a fresh page-finished event
# independently; retain bounded waits and fail closed if any signal is absent.
adb_launch_safe() {
  timeout --foreground 10s adb "$@"
}

adb_launch_safe logcat -c

launch_output="$(adb_launch_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || {
  printf '%s\n' "$launch_output"
  exit 1
}
printf '%s\n' "$launch_output"
if ! printf '%s\n' "$launch_output" | grep -q 'Starting: Intent'; then
  echo "Android did not acknowledge the Jerry activity-start request."
  exit 1
fi

process_id=""
process_deadline=$((SECONDS + 120))
while (( SECONDS < process_deadline )); do
  process_id="$(adb_launch_safe shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$process_id" ]]; then
    break
  fi
  sleep 3
done
if [[ -z "$process_id" ]]; then
  echo "Jerry application process did not become available within 120 seconds."
  exit 1
fi

activity_resumed=false
activity_deadline=$((SECONDS + 120))
while (( SECONDS < activity_deadline )); do
  activity_state="$(adb_launch_safe shell dumpsys activity activities 2>/dev/null || true)"
  if printf '%s\n' "$activity_state" |
      grep -E 'mResumedActivity:|ResumedActivity:' |
      grep -Fq 'com.projectjerry.android/.ui.MainActivity'; then
    activity_resumed=true
    break
  fi
  sleep 3
done
if [[ "$activity_resumed" != "true" ]]; then
  echo "Jerry MainActivity did not reach Android's resumed state within 120 seconds."
  exit 1
fi

page_loaded=false
page_deadline=$((SECONDS + 120))
while (( SECONDS < page_deadline )); do
  if adb_launch_safe logcat -d -s JerryWebView:I 2>/dev/null |
      grep -Fq 'page-finished url=https://localhost/public/index.html'; then
    page_loaded=true
    break
  fi
  sleep 3
done
if [[ "$page_loaded" != "true" ]]; then
  echo "Jerry bundled WebView page did not report a fresh page-finished event within 120 seconds."
  exit 1
fi

echo "Jerry standalone launch, process, resumed activity, and bundled WebView readiness verified: $process_id"

if [[ "$smoke_failed" == "1" ]]; then
  echo "One or more Android instrumentation tests failed or timed out; standalone launch was still verified."
  exit 1
fi
