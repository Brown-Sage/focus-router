// Cross-platform unit-test runner (Linux/macOS/Windows).
// Builds pure-logic modules with esbuild's JS API, then executes them under
// Electron in RUN_AS_NODE mode (resolves the binary per-platform).
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const moduleDir = mkdtempSync(path.join(os.tmpdir(), 'focus-router-test-'));

try {
  await build({
    entryPoints: ['src/store.ts', 'src/gamification.ts', 'src/shared/versions.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['node:*'],
    outdir: moduleDir,
    logLevel: 'silent',
  });

  const electron = require('electron'); // absolute binary path when required from Node
  const result = spawnSync(electron, [path.resolve('scripts', 'gamify.test.cjs')], {
    stdio: 'inherit',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', MODULE_DIR: moduleDir },
  });
  process.exit(result.status ?? 1);
} finally {
  rmSync(moduleDir, { recursive: true, force: true });
}
