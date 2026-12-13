#!/usr/bin/env bash
set -u

# Read-only Android/Termux preflight for Project Jerry.
# No package installation, network access, file mutation, build or test is performed.

failures=0
report() { printf '%-22s %s\n' "$1" "$2"; }
check_file() {
  if [ -f "$1" ]; then report "$1" "present"; else report "$1" "MISSING"; failures=$((failures+1)); fi
}
check_cmd() {
  if command -v "$1" >/dev/null 2>&1; then
    case "$1" in
      node) report "node" "$(node --version 2>/dev/null || echo available)" ;;
      npm) report "npm" "$(npm --version 2>/dev/null || echo available)" ;;
      git) report "git" "$(git --version 2>/dev/null || echo available)" ;;
      python) report "python" "$(python --version 2>&1 || echo available)" ;;
      bun) report "bun" "$(bun --version 2>/dev/null || echo available)" ;;
      java) report "java" "$(java -version 2>&1 | head -n 1 || echo available)" ;;
      gradle) report "gradle" "$(gradle --version 2>/dev/null | grep -m1 '^Gradle ' || echo available)" ;;
      adb) report "adb" "$(adb version 2>/dev/null | head -n 1 || echo available)" ;;
      *) report "$1" "available" ;;
    esac
  else
    report "$1" "not installed"
  fi
}

printf '%s\n' "Project Jerry — read-only Termux preflight"
report "date_utc" "$(date -u +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || echo unknown)"
report "kernel_arch" "$(uname -m 2>/dev/null || echo unknown)"
report "android_release" "$(getprop ro.build.version.release 2>/dev/null | tr -d '\r' || true)"
report "android_api" "$(getprop ro.build.version.sdk 2>/dev/null | tr -d '\r' || true)"
report "termux_prefix" "${PREFIX:-unset}"
report "working_directory" "$PWD"
report "storage" "$(df -h . 2>/dev/null | tail -n 1 | awk '{print $4 " available of " $2}' || echo unknown)"

for tool in node npm git python bun java gradle adb; do check_cmd "$tool"; done
report "ANDROID_HOME" "${ANDROID_HOME:-unset}"
report "ANDROID_SDK_ROOT" "${ANDROID_SDK_ROOT:-unset}"

printf '\n%s\n' "Repository file checks (run from repository root)"
for file in package.json bun.lock firebase.json src/lib/firebase-admin.ts src/middleware/firebaseAuthEmulator.integration.test.ts android-native/settings.gradle.kts android-native/build.gradle.kts android-native/app/build.gradle.kts android-native/app/src/main/AndroidManifest.xml scripts/android-emulator-smoke.sh; do
  check_file "$file"
done

if [ -f package.json ]; then
  if grep -q '"test:firebase:emulator"' package.json; then report "emulator_test_script" "registered"; else report "emulator_test_script" "MISSING"; failures=$((failures+1)); fi
  if grep -q '"test:auth:focused"' package.json; then report "focused_auth_test_script" "registered"; else report "focused_auth_test_script" "MISSING"; failures=$((failures+1)); fi
fi

if [ -f bun.lock ]; then
  report "lockfile" "Bun text lockfile present"
else
  report "lockfile" "bun.lock missing"
  failures=$((failures+1))
fi

if [ -f android-native/gradlew ]; then
  report "gradle_wrapper" "present"
else
  report "gradle_wrapper" "not present; CI provisions Gradle 8.9"
fi

printf '\n%s\n' "No files changed. No packages installed. No network or tests run."
if [ "$failures" -eq 0 ]; then
  printf '%s\n' "PREFLIGHT_RESULT=PASS (environment prerequisites only)"
else
  printf 'PREFLIGHT_RESULT=INCOMPLETE (%s missing checks)\n' "$failures"
fi
