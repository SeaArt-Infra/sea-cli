#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const version = process.env.RELEASE_VERSION ?? pkg.version;

const TARGET_MATRIX = {
  'darwin-arm64': { bunTarget: 'bun-darwin-arm64', ext: '' },
  'darwin-x64': { bunTarget: 'bun-darwin-x64', ext: '' },
  'linux-x64': { bunTarget: 'bun-linux-x64-baseline', ext: '' },
  'windows-x64': { bunTarget: 'bun-windows-x64-baseline', ext: '.exe' },
};

function detectHostPlatform() {
  const platform = process.platform;
  const arch = process.arch;

  if (platform === 'darwin' && arch === 'arm64') return 'darwin-arm64';
  if (platform === 'darwin' && arch === 'x64') return 'darwin-x64';
  if (platform === 'linux' && arch === 'x64') return 'linux-x64';
  if (platform === 'win32' && arch === 'x64') return 'windows-x64';

  throw new Error(
    `Unsupported host platform for default release build: ${platform}-${arch}. ` +
    'Set RELEASE_PLATFORM and RELEASE_TARGET explicitly.',
  );
}

const releasePlatform = process.env.RELEASE_PLATFORM ?? detectHostPlatform();
const targetConfig = TARGET_MATRIX[releasePlatform];

if (!targetConfig) {
  throw new Error(
    `Unsupported RELEASE_PLATFORM "${releasePlatform}". ` +
    `Expected one of: ${Object.keys(TARGET_MATRIX).join(', ')}`,
  );
}

const releaseTarget = process.env.RELEASE_TARGET ?? targetConfig.bunTarget;
const releaseDir = fileURLToPath(new URL('../dist/release/', import.meta.url));
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const outBase = `sac-${version}-${releasePlatform}${targetConfig.ext}`;
const outFile = join(releaseDir, outBase);

mkdirSync(dirname(outFile), { recursive: true });

const args = [
  'build',
  'src/main.ts',
  '--compile',
  '--minify',
  `--target=${releaseTarget}`,
  `--outfile=${outFile}`,
  `--define:process.env.CLI_VERSION=${JSON.stringify(version)}`,
];

const result = spawnSync('bun', args, {
  cwd: projectRoot,
  stdio: 'inherit',
  env: process.env,
});

if (result.error) {
  if (result.error.code === 'ENOENT') {
    throw new Error(
      'bun was not found in PATH. Install Bun before running `npm run build:release`.',
    );
  }

  throw result.error;
}

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log(`Built release binary: dist/release/${outBase}`);
