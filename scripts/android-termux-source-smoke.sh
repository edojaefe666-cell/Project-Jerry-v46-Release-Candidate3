#!/usr/bin/env bash
set -euo pipefail

# Run the dependency-free TypeScript request-validation test on Termux/Node.
# This is intentionally narrow: it does not claim the full app or Android APK works.

ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js is required. This script will not install it."
  exit 2
fi

if ! node --experimental-strip-types --version >/dev/null 2>&1; then
  echo "ERROR: This Node.js build does not support --experimental-strip-types."
  echo "Use a supported Node.js runtime; do not remove the TypeScript test."
  exit 2
fi

TEST_FILE="src/lib/opportunityScanRequest.test.ts"
if [ ! -f "$TEST_FILE" ] || [ ! -f "src/lib/opportunityScanRequest.ts" ]; then
  echo "ERROR: The dependency-free opportunity request test is not present in this checkout."
  exit 2
fi

echo "Running Jerry's dependency-free TypeScript request-validation test..."
node --experimental-strip-types --test "$TEST_FILE"

echo
echo "PASS: this isolated Jerry source test ran on the current Node.js runtime."
echo "LIMIT: this does not verify the full web app, database, Firebase, native Android build, or emulator."
