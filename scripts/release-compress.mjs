#!/usr/bin/env node

import { createGzip } from 'node:zlib';
import { createReadStream, createWriteStream, existsSync, readdirSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isAbsolute, resolve } from 'node:path';

const releaseDir = process.env.RELEASE_DIR
  ? (isAbsolute(process.env.RELEASE_DIR)
      ? process.env.RELEASE_DIR
      : resolve(process.cwd(), process.env.RELEASE_DIR))
  : fileURLToPath(new URL('../dist/release/', import.meta.url));

const unixTargets = readdirSync(releaseDir)
  .filter((name) => name.startsWith('sac-'))
  .filter((name) => !name.endsWith('.sha256'))
  .filter((name) => !name.endsWith('.gz'))
  .filter((name) => !name.endsWith('.zip'))
  .filter((name) => !name.endsWith('.exe'));

const windowsTargets = readdirSync(releaseDir)
  .filter((name) => name.startsWith('sac-'))
  .filter((name) => name.endsWith('.exe'))
  .filter((name) => !name.endsWith('.sha256'));

for (const name of readdirSync(releaseDir)) {
  if (name.endsWith('.gz') || name.endsWith('.zip')) {
    rmSync(join(releaseDir, name), { force: true });
  }
}

for (const name of unixTargets) {
  const input = join(releaseDir, name);
  const output = join(releaseDir, `${name}.gz`);
  await pipeline(
    createReadStream(input),
    createGzip({ level: 9 }),
    createWriteStream(output),
  );
  console.log(`Compressed ${basename(output)}`);
}

for (const name of windowsTargets) {
  const output = join(releaseDir, `${name}.zip`);
  if (existsSync(output)) rmSync(output, { force: true });
  try {
    execFileSync('zip', ['-j', '-9', output, join(releaseDir, name)], { stdio: 'inherit' });
    console.log(`Compressed ${basename(output)}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn(`Skipping ZIP compression for ${name}: ${message}`);
  }
}
