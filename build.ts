import { readFileSync, writeFileSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import { globSync } from 'fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
const VERSION = process.env.VERSION ?? pkg.version;
const OUT = 'dist/sac.mjs';
const isTest = process.argv.includes('--test');
const isE2E  = process.argv.includes('--e2e');

// Ensure dist directory exists
execSync('mkdir -p dist');

// Use local esbuild if available, fall back to npx
const esbinLocal = './node_modules/.bin/esbuild';
const esbuild = existsSync(esbinLocal) ? esbinLocal : 'npx --yes esbuild';

if (!isTest && !isE2E) {
  // Build main bundle
  execSync(
    `${esbuild} src/main.ts --bundle --platform=node --target=node18 --outfile=${OUT} --format=esm --minify --define:process.env.CLI_VERSION='"${VERSION}"'`,
    { stdio: 'inherit' },
  );

  const content = readFileSync(OUT);
  writeFileSync(OUT, Buffer.concat([Buffer.from('#!/usr/bin/env node\n'), content]));
  execSync(`chmod +x ${OUT}`);

  const size = (content.length / 1024).toFixed(0);
  console.log(`dist/sac.mjs  ${size}KB`);
} else if (isE2E) {
  // Build integration test bundle
  execSync('mkdir -p dist/test/integration');
  execSync(
    `${esbuild} test/integration/all-models.ts --bundle --platform=node --target=node18 --outfile=dist/test/integration/all-models.js --format=esm --external:node:* --external:undici`,
    { stdio: 'inherit' },
  );
  console.log('Built integration test bundle');
} else {
  // Build test files (each as its own bundle, not minified, with source maps)
  execSync('mkdir -p dist/test/helpers dist/test/output dist/test/errors dist/test/client dist/test/args dist/test/updater dist/test/commands/generate dist/test/commands/chat');
  const testFiles = globSync('test/**/*.test.ts');
  for (const file of testFiles) {
    const outFile = file.replace(/^test\//, 'dist/test/').replace(/\.ts$/, '.js');
    execSync(
      `${esbuild} ${file} --bundle --platform=node --target=node18 --outfile=${outFile} --format=esm --external:node:*`,
      { stdio: 'inherit' },
    );
  }
  // Also build helper
  execSync(
    `${esbuild} test/helpers/mock-server.ts --bundle --platform=node --target=node18 --outfile=dist/test/helpers/mock-server.js --format=esm --external:node:*`,
    { stdio: 'ignore' },
  );
  console.log(`Built ${testFiles.length} test files`);
}
