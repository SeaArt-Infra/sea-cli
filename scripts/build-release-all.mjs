#!/usr/bin/env node

import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const releaseDir = fileURLToPath(new URL('../dist/release/', import.meta.url));

const targets = [
  { platform: 'darwin-arm64', target: 'bun-darwin-arm64' },
  { platform: 'darwin-x64', target: 'bun-darwin-x64' },
  { platform: 'linux-x64', target: 'bun-linux-x64-baseline' },
  { platform: 'windows-x64', target: 'bun-windows-x64-baseline' },
];

if (process.argv.includes('--clean')) {
  rmSync(releaseDir, { recursive: true, force: true });
}

for (const item of targets) {
  const result = spawnSync('node', ['scripts/build-release.mjs'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      RELEASE_PLATFORM: item.platform,
      RELEASE_TARGET: item.target,
    },
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

console.log('Built all release binaries.');
