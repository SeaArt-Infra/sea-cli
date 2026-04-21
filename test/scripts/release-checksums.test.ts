import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scriptPath = join(process.cwd(), 'scripts', 'release-checksums.mjs');
const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('release-checksums script', () => {
  it('writes per-file .sha256 files and a combined checksum file', () => {
    const releaseDir = mkdtempSync(join(tmpdir(), 'sac-release-'));
    tempDirs.push(releaseDir);

    writeFileSync(join(releaseDir, 'sac-0.4.8-darwin-arm64'), 'binary-a');
    writeFileSync(join(releaseDir, 'sac-0.4.8-windows-x64.exe'), 'binary-b');
    writeFileSync(join(releaseDir, 'SHA256SUMS-linux-x64'), 'stale');

    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_DIR: releaseDir,
        CHECKSUMS_FILE: 'SHA256SUMS',
      },
    });

    assert.strictEqual(result.status, 0, result.stderr || result.stdout);

    const digestA = createHash('sha256').update('binary-a').digest('hex');
    const digestB = createHash('sha256').update('binary-b').digest('hex');

    assert.strictEqual(
      readFileSync(join(releaseDir, 'sac-0.4.8-darwin-arm64.sha256'), 'utf8'),
      `${digestA}  sac-0.4.8-darwin-arm64\n`,
    );
    assert.strictEqual(
      readFileSync(join(releaseDir, 'sac-0.4.8-windows-x64.exe.sha256'), 'utf8'),
      `${digestB}  sac-0.4.8-windows-x64.exe\n`,
    );
    assert.strictEqual(
      readFileSync(join(releaseDir, 'SHA256SUMS'), 'utf8'),
      `${digestA}  sac-0.4.8-darwin-arm64\n${digestB}  sac-0.4.8-windows-x64.exe\n`,
    );
  });

  it('fails when the release directory has no artifacts', () => {
    const releaseDir = mkdtempSync(join(tmpdir(), 'sac-release-empty-'));
    tempDirs.push(releaseDir);

    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: 'utf8',
      env: {
        ...process.env,
        RELEASE_DIR: releaseDir,
      },
    });

    assert.notStrictEqual(result.status, 0);
    assert.match(result.stderr, /No release artifacts found/);
  });
});
