#!/usr/bin/env bash
set -euo pipefail

adb_safe() { timeout --foreground 45s adb "$@"; }
adb_install() { timeout --foreground 180s adb "$@"; }

timeout --foreground 180s adb wait-for-device
for attempt in $(seq 1 60); do
  boot="$(adb_safe shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  if [[ "$boot" == "1" ]]; then break; fi
  sleep 2
done
test "$(adb_safe shell getprop sys.boot_completed | tr -d '\r')" = "1"
test "$(adb_safe shell getprop ro.build.version.sdk | tr -d '\r')" = "29"

stable=0
for attempt in $(seq 1 60); do
  packages="$(adb_safe shell cmd package list packages 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$packages" | grep -q '^package:' &&
     adb_safe shell pm path android >/dev/null 2>&1 &&
     adb_safe shell service check activity 2>&1 | grep -q found &&
     adb_safe shell service check mount 2>&1 | grep -q found; then
    stable=$((stable + 1))
    if [[ "$stable" -ge 3 ]]; then
      echo "Android 10 Package Manager/storage services are stable."
      break
    fi
  else
    stable=0
  fi
  echo "Waiting for Android 10 Package Manager/storage services ($attempt/60)..."
  sleep 4
done
test "$stable" -ge 3

gradle --no-daemon -p android-native :app:assembleDebugAndroidTest
echo "Installing Jerry debug APK (bounded 180-second install timeout)..."
adb_install install -r android-native/app/build/outputs/apk/debug/app-debug.apk
echo "Installing Jerry Android instrumentation APK (bounded 180-second install timeout)..."
adb_install install -r android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk

output="$(mktemp)"
if ! timeout --foreground 300s adb shell am instrument -w -e class 'com.projectjerry.android.ui.MainActivitySmokeTest#bundledJerryUiRendersOnAndroidApi29' com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner 2>&1 | tee "$output"; then
  cat "$output"
  adb logcat -d -t 1600 | grep -i -E 'WebView|chromium|FATAL EXCEPTION|AndroidRuntime|ANR' | tail -n 200 || true
  rm -f "$output"
  exit 1
fi
if grep -q 'FAILURES!!!' "$output" || ! grep -Eq '^OK \([0-9]+ tests?\)
rm -f "$output"

adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity
for attempt in $(seq 1 30); do
  state="$(adb_safe shell dumpsys activity activities 2>/dev/null || true)"
  pid="$(adb_safe shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' && [[ -n "$pid" ]]; then
    echo "Jerry MainActivity is running: $pid"
    exit 0
  fi
  sleep 3
done
adb logcat -d -t 1600 | grep -i -E 'WebView|chromium|FATAL EXCEPTION|AndroidRuntime|ANR' | tail -n 200 || true
exit 1
 "$output"; then
  cat "$output"
  echo "Android 10 WebView diagnostics (console, Chromium, runtime and ANR):"
  adb logcat -d -t 2400 | grep -i -E 'JerryWebView|WebView|chromium|FATAL EXCEPTION|AndroidRuntime|ANR' | tail -n 260 || true
  rm -f "$output"
  exit 1
fi
rm -f "$output"

adb_safe shell am start -n com.projectjerry.android/.ui.MainActivity
for attempt in $(seq 1 30); do
  state="$(adb_safe shell dumpsys activity activities 2>/dev/null || true)"
  pid="$(adb_safe shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' && [[ -n "$pid" ]]; then
    echo "Jerry MainActivity is running: $pid"
    exit 0
  fi
  sleep 3
done
adb logcat -d -t 1600 | grep -i -E 'WebView|chromium|FATAL EXCEPTION|AndroidRuntime|ANR' | tail -n 200 || true
exit 1
