#!/usr/bin/env bash
# Unit tests for pure logic modules (store, gamification).
# Runs under Electron's bundled Node via ELECTRON_RUN_AS_NODE.
set -euo pipefail
cd "$(dirname "$0")/.."

MODULE_DIR=$(mktemp -d)
trap 'rm -rf "$MODULE_DIR"' EXIT

npx esbuild src/store.ts src/gamification.ts src/shared/versions.ts \
  --bundle --platform=node --format=cjs \
  "--external:node:*" --outdir="$MODULE_DIR" > /dev/null

ELECTRON_RUN_AS_NODE=1 MODULE_DIR="$MODULE_DIR" \
  ./node_modules/electron/dist/electron scripts/gamify.test.cjs
