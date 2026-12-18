#!/usr/bin/env bash
set -euo pipefail

# Bound every ADB invocation so a wedged API 29 emulator cannot hang CI.
adb_safe() {
  timeout --foreground 45s adb "$@"
}

timeout --foreground 180s adb wait-for-device
for attempt in $(seq 1 60); do
  boot_completed="$(adb_safe shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  [[ "$boot_completed" == "1" ]] && break
  sleep 2
done

test "$(adb_safe shell getprop sys.boot_completed | tr -d '\r')" = "1"
test "$(adb_safe shell getprop ro.build.version.sdk | tr -d '\r')" = "29"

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

gradle --no-daemon -p android-native :app:assembleDebugAndroidTest
wait_for_package_manager

install_with_retry() {
  local apk="$1" attempt install_log
  test -s "$apk"
  echo "Installing $(basename "$apk") ($(stat -c '%s' "$apk") bytes; SHA-256 $(sha256sum "$apk" | cut -d ' ' -f 1))."
  for attempt in $(seq 1 3); do
    install_log="$(mktemp)"
    # API 29 repeatedly timed out on adb's default streaming install even
    # though Package Manager probes succeeded. Use push-then-install mode to
    # separate file transfer from Package Installer and retain actionable output.
    if timeout --foreground 180s adb install --no-streaming -r "$apk" 2>&1 | tee "$install_log"; then
      rm -f "$install_log"
      return 0
    fi
    echo "Non-streaming APK install attempt $attempt failed or timed out."
    cat "$install_log"
    rm -f "$install_log"
    adb_safe devices -l || true
    adb_safe shell getprop sys.boot_completed || true
    adb_safe shell df -h /data || true
    adb_safe shell pm list packages -3 || true
    adb logcat -d -t 900 | grep -i -E 'PackageManager|PackageInstaller|installd|system_server|FATAL EXCEPTION|am_crash' | tail -n 160 || true
    wait_for_package_manager
    sleep 3
  done
  echo "APK installation failed after three non-streaming attempts: $apk"
  return 1
}

install_with_retry android-native/app/build/outputs/apk/debug/app-debug.apk
install_with_retry android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk

instrumentation_log="$(mktemp)"
if ! timeout --signal=TERM --kill-after=15s 180s adb shell am instrument -w \
  com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$instrumentation_log"; then
  echo "Android instrumentation command failed or exceeded its 180-second limit."
  cat "$instrumentation_log"
  echo "Collecting Android 10 instrumentation diagnostics."
  adb logcat -d -t 1800 | grep -i -E 'JerrySmokeTest|JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|am_anr|ANR' | tail -n 220 || true
  adb shell am force-stop com.projectjerry.android.test || true
  adb shell am force-stop com.projectjerry.android || true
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

launch_output="$(adb_safe shell am start -W -n com.projectjerry.android/.ui.MainActivity 2>&1)" || {
  printf '%s\n' "$launch_output"
  exit 1
}
printf '%s\n' "$launch_output"
if ! printf '%s\n' "$launch_output" | grep -q '^Status: ok$'; then
  echo "Jerry MainActivity did not report a successful launch."
  exit 1
fi
sleep 5
process_id="$(adb_safe shell pidof com.projectjerry.android | tr -d '\r')"
test -n "$process_id"
echo "Jerry MainActivity process is running: $process_id"
