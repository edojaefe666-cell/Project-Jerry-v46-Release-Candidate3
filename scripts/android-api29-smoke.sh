#!/usr/bin/env bash
set -euo pipefail
adb wait-for-device
for attempt in $(seq 1 60); do
  boot_completed="$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  if [ "$boot_completed" = "1" ]; then break; fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = "1"
test "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" = "29"

# API 29 may report boot complete before PackageManager and dependent services are ready.
package_manager_stable=0
package_manager_ready=false
for attempt in $(seq 1 90); do
  if adb shell pm path android 2>/dev/null | grep -q '^package:' &&
     adb shell service check package 2>&1 | grep -q 'found' &&
     adb shell service check activity 2>&1 | grep -q 'found' &&
     adb shell service check mount 2>&1 | grep -q 'found'; then
    package_manager_stable=$((package_manager_stable + 1))
    if [ "$package_manager_stable" -ge 3 ]; then
      package_manager_ready=true
      echo "Package Manager and dependent services are stable (attempt $attempt)."
      break
    fi
  else
    package_manager_stable=0
  fi
  sleep 4
done
if [ "$package_manager_ready" != "true" ]; then
  adb shell service check package || true
  adb shell service check activity || true
  adb shell service check mount || true
  adb shell getprop | grep -E 'init\.svc\.(package|system_server)|sys\.boot_completed' || true
  adb logcat -d -t 1200 | grep -i -E 'PackageManager|PackageInstaller|StorageManager|system_server|FATAL EXCEPTION' | tail -n 160 || true
  exit 1
fi

gradle --no-daemon -p android-native :app:assembleDebugAndroidTest
adb install -r android-native/app/build/outputs/apk/debug/app-debug.apk
adb install -r android-native/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell am instrument -w com.projectjerry.android.test/androidx.test.runner.AndroidJUnitRunner

# Avoid am start -W timing out on cold API 29 emulators; verify activity and process.
launch_output="$(adb shell am start -n com.projectjerry.android/.ui.MainActivity 2>&1)" || true
printf '%s\n' "$launch_output"
resumed=false
for attempt in $(seq 1 45); do
  activity_state="$(timeout --foreground 12s adb shell dumpsys activity activities 2>/dev/null || true)"
  process_id="$(timeout --foreground 12s adb shell pidof com.projectjerry.android 2>/dev/null | tr -d '\r' || true)"
  if printf '%s\n' "$activity_state" | grep -Fq 'com.projectjerry.android/.ui.MainActivity' && [ -n "$process_id" ]; then
    resumed=true
    echo "Jerry MainActivity resumed with process $process_id"
    break
  fi
  sleep 4
done
if [ "$resumed" != "true" ]; then
  adb shell dumpsys activity activities 2>&1 | tail -n 120 || true
  adb logcat -d -t 1600 | grep -i -E 'JerryWebView|chromium|WebView|FATAL EXCEPTION|AndroidRuntime|ANR' | tail -n 220 || true
  exit 1
fi
