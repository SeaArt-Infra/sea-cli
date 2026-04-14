import { readFileSync, writeFileSync, existsSync } from 'fs';
import { execSync } from 'child_process';

const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
const VERSION = process.env.VERSION ?? pkg.version;
const OUT = 'dist/sac.mjs';

// Ensure dist directory exists
execSync('mkdir -p dist');

// Use local esbuild if available, fall back to npx
const esbinLocal = './node_modules/.bin/esbuild';
const esbuild = existsSync(esbinLocal) ? esbinLocal : 'npx --yes esbuild';

execSync(
  `${esbuild} src/main.ts --bundle --platform=node --target=node18 --outfile=${OUT} --format=esm --minify --define:process.env.CLI_VERSION='"${VERSION}"'`,
  { stdio: 'inherit' },
);

const content = readFileSync(OUT);
writeFileSync(OUT, Buffer.concat([Buffer.from('#!/usr/bin/env node\n'), content]));
execSync(`chmod +x ${OUT}`);

const size = (content.length / 1024).toFixed(0);
console.log(`dist/sac.mjs  ${size}KB`);
