import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scriptPath = join(process.cwd(), 'scripts', 'publish-release.mjs');
const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('publish-release script', () => {
  it('fails when release artifacts are missing', () => {
    const releaseDir = mkdtempSync(join(tmpdir(), 'sac-publish-empty-'));
    tempDirs.push(releaseDir);

    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_DIR: releaseDir,
        GITHUB_REPOSITORY: 'seaart/sac',
        GITHUB_TOKEN: 'test-token',
      },
    });

    assert.notStrictEqual(result.status, 0);
    assert.match(result.stderr, /No release artifacts found/);
  });

  it('fails with a clear error when GITHUB_TOKEN is missing', () => {
    const releaseDir = mkdtempSync(join(tmpdir(), 'sac-publish-assets-'));
    tempDirs.push(releaseDir);
    writeFileSync(join(releaseDir, 'sac-0.4.8-linux-x64'), 'binary');

    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_DIR: releaseDir,
        GITHUB_REPOSITORY: 'seaart/sac',
        GITHUB_TOKEN: '',
      },
    });

    assert.notStrictEqual(result.status, 0);
    assert.match(result.stderr, /GITHUB_TOKEN is required/);
  });
});
