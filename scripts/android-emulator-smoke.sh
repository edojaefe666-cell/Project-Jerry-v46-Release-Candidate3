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
# emulator user is unlocked. Verify this before Keystore/SharedPreferences tests.
adb_safe shell input keyevent 82 || true
adb_safe shell wm dismiss-keyguard || true
adb_safe shell input keyevent 66 || true
user_unlocked=false
for attempt in $(seq 1 30); do
  user_state="$(adb_safe shell dumpsys user 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$user_state" | grep -q 'RUNNING_UNLOCKED'; then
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

# Cloud recovery is deliberately separate from Android-local recovery.
# Do not consume a one-time local assertion from the cloud-only response handler.
main_activity="android-native/app/src/main/java/com/projectjerry/android/ui/MainActivity.kt"
if grep -q 'verifyAndConsume(' "$main_activity" ||
   grep -q 'AndroidKeystoreEmergencyStopReplayGuard' "$main_activity"; then
  echo "Cloud-only recovery must not consume or initialize the local assertion replay guard."
  exit 1
fi
grep -q 'Cloud-only recovery must not consume the one-time local assertion' "$main_activity"
grep -q 'val assertionVerified = false' "$main_activity"

gradle --no-daemon -p android-native :app:testDebugUnitTest :app:assembleDebugAndroidTest
wait_for_package_manager

install_with_retry() {
  local apk="$1" attempt remote_apk install_log push_status install_status
  install_log="$(mktemp)"
  remote_apk="/data/local/tmp/$(basename "$apk")"
  for attempt in $(seq 1 2); do
    echo "Pushing $(basename "$apk") to the emulator (attempt $attempt/2)..."
    push_status=0
    timeout --foreground 150s adb push "$apk" "$remote_apk" 2>&1 | tee "$install_log" || push_status=$?
    if [[ "$push_status" -eq 0 ]]; then
      echo "Installing on-device APK with Package Manager..."
      install_status=0
      timeout --foreground 120s adb shell pm install -r "$remote_apk" 2>&1 | tee "$install_log" || install_status=$?
      if [[ "$install_status" -eq 0 ]] && grep -q '^Success' "$install_log"; then
        rm -f "$install_log"
        return 0
      fi
    else
      install_status="$push_status"
    fi
    echo "APK transfer/install attempt $attempt failed (exit $install_status); collecting focused diagnostics."
    cat "$install_log"
    adb_safe shell df -h /data 2>&1 || true
    adb_safe shell ls -lh "$remote_apk" 2>&1 || true
    adb_safe shell dumpsys package 2>&1 | tail -n 100 || true
    adb logcat -d -t 1000 2>&1 | grep -i -E 'PackageManager|PackageInstaller|installd|dex2oat|FATAL EXCEPTION|system_server|INSTALL_' | tail -n 120 || true
    if [[ "$attempt" -lt 2 ]]; then
      wait_for_package_manager
      sleep 2
    fi
  done
  rm -f "$install_log"
  echo "APK transfer/install failed after two bounded attempts: $apk"
  return 1
}
install_with_retry android-native/app/build/outputs/apk/debug/app-debug.apk
install_with_retry android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
# Run the real WebView render test first while Android 10 is freshest, then
# run the Keystore integration tests in isolated instrumentation processes.
# AndroidJUnitRunner can stall after one test class on constrained API 29 images;
# separate invocations make failures attributable and prevent one suite from
# starving the UI-render assertion.
run_instrumentation_class() {
  local test_class="$1" instrumentation_log instrumentation_output
  instrumentation_log="$(mktemp)"
  echo "Running Android instrumentation class: $test_class"
  if ! timeout --signal=TERM --kill-after=15s 420s adb shell am instrument -w \
    -e class "$test_class" \
    com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$instrumentation_log"; then
    echo "Android instrumentation failed or exceeded its 420-second limit: $test_class"
    cat "$instrumentation_log"
    echo "Android 10 emulator state at instrumentation failure:"
    adb_safe devices -l || true
    adb_safe shell getprop sys.boot_completed || true
    adb_safe shell getprop init.svc.system_server || true
    adb_safe shell getprop init.svc.bootanim || true
    adb_safe shell dumpsys activity activities 2>&1 | tail -n 120 || true
    echo "Focused Android runtime diagnostics:"
    adb logcat -d -t 2400 2>&1 | grep -i -E 'JerryWebView|chromium|WebView|ActivityTaskManager|ActivityManager|system_server|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR in|cr_.*renderer|PackageManager' | tail -n 240 || true
    rm -f "$instrumentation_log"
    return 1
  fi
  instrumentation_output="$(cat "$instrumentation_log")"
  rm -f "$instrumentation_log"
  if printf '%s\n' "$instrumentation_output" | grep -q 'FAILURES!!!'; then
    echo "Android instrumentation reported failures in $test_class."
    adb logcat -d -t 1600 | grep -i -E 'JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|cr_.*renderer' | tail -n 180 || true
    return 1
  fi
  if ! printf '%s\n' "$instrumentation_output" | grep -Eq '^OK \([0-9]+ tests?\)$'; then
    echo "Android instrumentation did not report a complete passing summary for $test_class."
    return 1
  fi
}

run_instrumentation_class com.projectjerry.android.ui.MainActivitySmokeTest
run_instrumentation_class com.projectjerry.android.security.DeviceMemoryExchangeKeyStoreTest
run_instrumentation_class com.projectjerry.android.security.DeviceSigningKeyStoreTest
run_instrumentation_class com.projectjerry.android.security.AndroidKeystoreEmergencyStopReplayGuardTest
# EmergencyStopControllerTest is a JVM unit test and already ran in :app:testDebugUnitTest.
# It is intentionally not invoked through AndroidJUnitRunner.

# Do not use am start -W here: on API 29 it can report Status: timeout
# while the Activity is still starting, even though the instrumentation runner
# has already launched it. Start asynchronously and verify the process directly.
launch_output="$(adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)"
printf '%s\n' "$launch_output"
process_id=""
for attempt in $(seq 1 30); do
  process_id="$(adb_safe shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$process_id" ]]; then
    break
  fi
  sleep 2
done
if [[ -z "$process_id" ]]; then
  echo "Jerry MainActivity process did not start. Focused runtime diagnostics:"
  adb logcat -d -t 1600 | grep -i -E 'JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|ActivityTaskManager|ActivityManager|am_crash|ANR in' | tail -n 220 || true
  adb_safe shell dumpsys activity activities 2>&1 | tail -n 100 || true
  exit 1
fi
sleep 5
echo "Jerry MainActivity process is running: $process_id"
adb logcat -d -t 1200 | grep -i -E 'JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|ActivityTaskManager|ActivityManager' | tail -n 100 || true
