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

# Gradle runs while the emulator is alive and can coincide with delayed
# system-service startup on constrained API 29 images. Re-check Package
# Manager immediately before installs, not only once before the build.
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

gradle --no-daemon -p android-native :app:assembleDebugAndroidTest
wait_for_package_manager

install_with_retry() {
  local apk="$1" attempt
  for attempt in $(seq 1 5); do
    # Bound adb install itself: API 29 Package Installer can wedge even
    # after Package Manager briefly reports ready. Never let one install
    # consume the entire workflow's 20-minute smoke-test budget.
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
# The Android shell can return exit code 0 even when instrumentation reports
# JUnit failures. Inspect the runner output explicitly so a red test cannot
# be hidden behind a successful adb process exit code.
# Instrumentation includes Android Keystore/ECDH/AES-GCM integration tests.
# Allow more than the generic 45-second ADB probe timeout, and stream output
# so a slow or wedged test reports its last visible progress in CI.
run_instrumentation_class() {
  local test_class="$1"
  local instrumentation_log
  instrumentation_log="$(mktemp)"
  echo "Starting isolated Android instrumentation class: $test_class"
  if ! timeout --foreground 180s adb shell am instrument -w -r \
    -e class "$test_class" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$instrumentation_log"; then
    echo "Instrumentation class failed or exceeded its 180-second limit: $test_class"
    echo "Active instrumentation:"
    adb_safe shell dumpsys activity instrumentation || true
    echo "Focused Android runtime diagnostics:"
    adb logcat -d -t 1800 | grep -i -E 'AndroidJUnitRunner|Instrumentation|TestRunner|AndroidRuntime|FATAL EXCEPTION|ANR|ActivityManager|system_server|chromium|WebView|cr_.*renderer|keystore' | tail -n 240 || true
    echo "Recent full logcat tail:"
    adb logcat -d -t 500 | tail -n 180 || true
    cat "$instrumentation_log"
    rm -f "$instrumentation_log"
    return 1
  fi
  if grep -q 'FAILURES!!!' "$instrumentation_log"; then
    echo "Android instrumentation reported failed assertions in: $test_class"
    adb logcat -d -t 1800 | grep -i -E 'AndroidRuntime|FATAL EXCEPTION|ANR|chromium|WebView|cr_.*renderer|keystore' | tail -n 180 || true
    rm -f "$instrumentation_log"
    return 1
  fi
  if ! grep -Eq '^OK \([0-9]+ tests?\)$' "$instrumentation_log"; then
    echo "Instrumentation class did not report a complete passing summary: $test_class"
    cat "$instrumentation_log"
    rm -f "$instrumentation_log"
    return 1
  fi
  echo "Instrumentation class passed: $test_class"
  rm -f "$instrumentation_log"
}

# Run security and persistence suites separately before launching the WebView
# smoke tests. Isolating classes identifies a hung subsystem instead of
# losing all progress inside one opaque four-minute instrumentation session.
run_instrumentation_class \
  com.projectjerry.android.security.DeviceSigningKeyStoreTest
run_instrumentation_class \
  com.projectjerry.android.security.EncryptedEmergencyStopStoreTest
run_instrumentation_class \
  com.projectjerry.android.ui.MainActivitySmokeTest

# Do not use `am start -W` here: on API 29 the Activity Manager can
# report "Status: timeout" after its internal 10-second wait even though
# instrumentation has already launched and verified the activity. Start
# asynchronously, then verify the actual application process and resumed
# activity with bounded polling.
launch_output="$(adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || {
  printf '%s\n' "$launch_output"
  exit 1
}
printf '%s\n' "$launch_output"
if ! printf '%s\n' "$launch_output" | grep -q 'Starting: Intent'; then
  echo "Android did not accept the Jerry MainActivity launch request."
  exit 1
fi
process_id=""
for attempt in $(seq 1 30); do
  process_id="$(adb_safe shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$process_id" ]]; then
    break
  fi
  echo "Waiting for Jerry application process (attempt $attempt/30)..."
  sleep 2
done
if [[ -z "$process_id" ]]; then
  echo "Jerry application process did not start after the launch request."
  adb_safe shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity|com.projectjerry.android' | tail -n 40 || true
  adb logcat -d -t 700 | grep -i -E 'AndroidRuntime|FATAL EXCEPTION|ANR|ActivityTaskManager|com.projectjerry.android' | tail -n 120 || true
  exit 1
fi
echo "Jerry MainActivity process is running: $process_id"
adb_safe shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | tail -n 5 || true
