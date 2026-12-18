#!/usr/bin/env bash
set -u

# Read-only Android/Termux capability preflight for Project Jerry.
# This script reports what the current phone can run; it installs nothing,
# changes no files, starts no emulator, and never prints credentials.

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$ROOT" || exit 1

pass() { printf '[OK]   %s\n' "$1"; }
warn() { printf '[INFO] %s\n' "$1"; }
fail() { printf '[MISS] %s\n' "$1"; }
version_of() {
  local command_name="$1"
  shift
  if command -v "$command_name" >/dev/null 2>&1; then
    "$command_name" "$@" 2>&1 | head -n 1
  else
    printf 'not installed'
  fi
}

printf '\nPROJECT JERRY — ANDROID / TERMUX PREFLIGHT\n'
printf 'Repository: %s\n' "$ROOT"
printf 'Date (device local): %s\n' "$(date '+%Y-%m-%d %H:%M:%S %z' 2>/dev/null || printf unknown)"
printf 'Architecture: %s\n' "$(uname -m 2>/dev/null || printf unknown)"
printf 'Kernel: %s\n' "$(uname -sr 2>/dev/null || printf unknown)"

if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX" ]; then
  pass "Termux prefix detected: $PREFIX"
else
  warn "Termux PREFIX not detected; this may not be a Termux shell."
fi

if command -v getprop >/dev/null 2>&1; then
  sdk="$(getprop ro.build.version.sdk 2>/dev/null | tr -d '\r')"
  release="$(getprop ro.build.version.release 2>/dev/null | tr -d '\r')"
  [ -n "$sdk" ] && pass "Android SDK/API: $sdk" || warn "Android SDK/API unavailable"
  [ -n "$release" ] && pass "Android release: $release" || true
else
  warn "Android getprop unavailable"
fi

printf '\nRUNTIME TOOLING\n'
for item in "node|--version" "npm|--version" "python|--version" "git|--version" "gh|--version" "bun|--version" "java|-version" "gradle|--version" "adb|version" "unzip|-v"; do
  name="${item%%|*}"
  args="${item#*|}"
  if command -v "$name" >/dev/null 2>&1; then
    # Avoid printing environment/configuration or credentials; only show version lines.
    first_line="$(version_of "$name" $args)"
    pass "$name: $first_line"
  else
    fail "$name is not installed"
  fi
done

printf '\nDEVICE STORAGE\n'
if command -v df >/dev/null 2>&1; then
  df -h "$HOME" 2>/dev/null | tail -n 1 || warn "Could not read free storage"
fi

printf '\nREPOSITORY STATE\n'
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  pass "Git repository detected"
  printf 'Branch: %s\n' "$(git branch --show-current)"
  if [ -z "$(git status --porcelain 2>/dev/null)" ]; then
    pass "Working tree clean"
  else
    warn "Working tree has local changes; preserve them before any update"
  fi
else
  warn "Not inside a Git working tree"
fi

if [ -f "android-native/gradlew" ]; then
  pass "Native Android Gradle wrapper found in checkout"
elif [ -d "android-native" ]; then
  warn "android-native directory exists, but gradlew is missing"
else
  warn "android-native directory is not extracted at repository root"
fi

archive=""
for candidate in ./*.zip; do
  [ -f "$candidate" ] || continue
  archive="$candidate"
  break
done

if [ -n "$archive" ]; then
  pass "Release archive found: $archive"
  if command -v unzip >/dev/null 2>&1; then
    if unzip -Z1 "$archive" 2>/dev/null | grep -qE '(^|/)android-native/gradlew$'; then
      pass "Archive contains an Android Gradle wrapper"
    else
      warn "No android-native/gradlew path found in the release archive"
    fi
    if unzip -Z1 "$archive" 2>/dev/null | grep -qE '(^|/)package.json$'; then
      pass "Archive contains a Node/Bun package manifest"
    else
      warn "No package.json found in the release archive"
    fi
  else
    warn "Install-free archive inspection unavailable because unzip is missing"
  fi
else
  warn "No root-level ZIP archive found"
fi

printf '\nIMPORTANT TEST BOUNDARIES\n'
warn "This is a read-only preflight, not an application build or app launch test."
warn "The Android emulator smoke test requires a separate emulator + ADB environment."
warn "A physical Android 10 phone can test Termux-compatible scripts and web access, but cannot prove emulator instrumentation passed."
warn "Do not install dependencies or run migrations until the source package and its supported runtime are confirmed."

printf '\nPREFLIGHT COMPLETE — no files or settings were changed.\n'
