#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isAbsolute, join, resolve } from 'node:path';

const releasePath = process.env.RELEASE_DIR
  ? (isAbsolute(process.env.RELEASE_DIR)
      ? process.env.RELEASE_DIR
      : resolve(process.cwd(), process.env.RELEASE_DIR))
  : fileURLToPath(new URL('../dist/release/', import.meta.url));
const checksumsFile = process.env.CHECKSUMS_FILE ?? 'SHA256SUMS';

const files = readdirSync(releasePath)
  .filter((name) => !name.endsWith('.sha256'))
  .filter((name) => name !== checksumsFile && !name.startsWith('SHA256SUMS-'))
  .map((name) => {
    const path = join(releasePath, name);
    return {
      name,
      path,
      isFile: statSync(path).isFile(),
    };
  })
  .filter((entry) => entry.isFile)
  .sort((a, b) => a.name.localeCompare(b.name));

if (files.length === 0) {
  throw new Error('No release artifacts found in dist/release.');
}

const lines = [];

for (const file of files) {
  const digest = createHash('sha256').update(readFileSync(file.path)).digest('hex');
  const line = `${digest}  ${file.name}`;
  lines.push(line);
  writeFileSync(join(releasePath, `${file.name}.sha256`), `${line}\n`);
}

writeFileSync(join(releasePath, checksumsFile), `${lines.join('\n')}\n`);
console.log(`Wrote checksums for ${files.length} artifact(s).`);
