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

# Credential-encrypted Android storage is unavailable until the primary
# emulator user is unlocked. Explicitly dismiss the emulator keyguard before
# running Keystore/SharedPreferences instrumentation; do not change app storage
# semantics merely to accommodate a locked test device.
adb_safe shell input keyevent 82 || true
adb_safe shell wm dismiss-keyguard || true
adb_safe shell input keyevent 66 || true
user_unlocked=false
for attempt in $(seq 1 30); do
  user_state="$(adb_safe shell dumpsys user 2>/dev/null | tr -d '\\r' || true)"
  if printf '%s\\n' "$user_state" | grep -q 'RUNNING_UNLOCKED'; then
    user_unlocked=true
    echo "Android primary user is unlocked (attempt $attempt)."
    break
  fi
  echo "Waiting for Android primary user unlock (attempt $attempt/30)..."
  sleep 2
done
if [[ "$user_unlocked" != "true" ]]; then
  echo "Android primary user did not unlock; credential-encrypted storage tests cannot run."
  adb_safe shell dumpsys user || true
  adb_safe shell dumpsys window policy || true
  exit 1
fi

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
# The Android shell can return exit code 0 even when instrumentation reports
# JUnit failures. Inspect the runner output explicitly so a red test cannot
# be hidden behind a successful adb process exit code.
# Instrumentation includes Android Keystore/ECDH/AES-GCM integration tests.
# Allow more than the generic 45-second ADB probe timeout, and stream output
# so a slow or wedged test reports its last visible progress in CI.
instrumentation_log="$(mktemp)"
if ! timeout --foreground 240s adb shell am instrument -w \
  com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$instrumentation_log"; then
  echo "Android instrumentation command failed or exceeded its 240-second limit."
  cat "$instrumentation_log"
  echo "Focused WebView, app-process and Android runtime diagnostics:"
  adb_safe shell dumpsys activity activities 2>&1 | tail -n 100 || true
  adb_safe shell dumpsys activity processes 2>&1 | tail -n 80 || true
  adb_safe shell ps -A 2>&1 | grep -i -E 'jerry|instrument|webview|chromium' | tail -n 80 || true
  adb logcat -d -t 2400 | grep -i -E 'JerryLifecycle|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR in|Instrumentation|ActivityTaskManager|ActivityManager' | tail -n 260 || true
  rm -f "$instrumentation_log"
  exit 1
fi
instrumentation_output="$(cat "$instrumentation_log")"
rm -f "$instrumentation_log"
if printf '%s\n' "$instrumentation_output" | grep -q 'FAILURES!!!'; then
  echo "Android instrumentation reported one or more failed tests."
  echo "Focused WebView and application diagnostics:"
  adb logcat -d -t 1600 | grep -i -E 'JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|cr_.*renderer' | tail -n 180 || true
  exit 1
fi
if ! printf '%s\n' "$instrumentation_output" | grep -Eq '^OK \([0-9]+ tests?\)$'; then
  echo "Android instrumentation did not report a complete passing test summary."
  exit 1
fi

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
