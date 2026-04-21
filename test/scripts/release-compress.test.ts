import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scriptPath = join(process.cwd(), 'scripts', 'release-compress.mjs');
const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('release-compress script', () => {
  it('creates gzip archives for unix binaries and zip for windows binaries', () => {
    const releaseDir = mkdtempSync(join(tmpdir(), 'sac-release-compress-'));
    tempDirs.push(releaseDir);

    writeFileSync(join(releaseDir, 'sac-0.4.8-darwin-arm64'), 'darwin-binary');
    writeFileSync(join(releaseDir, 'sac-0.4.8-linux-x64'), 'linux-binary');
    writeFileSync(join(releaseDir, 'sac-0.4.8-windows-x64.exe'), 'windows-binary');

    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_DIR: releaseDir,
      },
    });

    assert.strictEqual(result.status, 0, result.stderr || result.stdout);
    assert.strictEqual(
      gunzipSync(readFileSync(join(releaseDir, 'sac-0.4.8-darwin-arm64.gz'))).toString(),
      'darwin-binary',
    );
    assert.strictEqual(
      gunzipSync(readFileSync(join(releaseDir, 'sac-0.4.8-linux-x64.gz'))).toString(),
      'linux-binary',
    );
    assert.ok(readFileSync(join(releaseDir, 'sac-0.4.8-windows-x64.exe.zip')).length > 0);
  });
});
