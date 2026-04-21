import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const scriptPath = join(process.cwd(), 'scripts', 'build-release.mjs');

describe('build-release script', () => {
  it('rejects unsupported RELEASE_PLATFORM values', () => {
    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_PLATFORM: 'linux-arm64',
      },
    });

    assert.notStrictEqual(result.status, 0);
    assert.match(result.stderr, /Unsupported RELEASE_PLATFORM "linux-arm64"/);
  });

  it('fails with a clear error when bun is unavailable', () => {
    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: '',
        RELEASE_PLATFORM: 'linux-x64',
        RELEASE_TARGET: 'bun-linux-x64-baseline',
      },
    });

    assert.notStrictEqual(result.status, 0);
    assert.match(result.stderr, /bun was not found in PATH/);
  });
});
