import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectReleasePlatform, resolveInstalledBinaryPath, resolveReleaseAsset } from '../../src/updater.ts';

describe('detectReleasePlatform', () => {
  it('maps supported host platforms to release platforms', () => {
    assert.strictEqual(detectReleasePlatform('darwin', 'arm64'), 'darwin-arm64');
    assert.strictEqual(detectReleasePlatform('darwin', 'x64'), 'darwin-x64');
    assert.strictEqual(detectReleasePlatform('linux', 'x64'), 'linux-x64');
    assert.strictEqual(detectReleasePlatform('win32', 'x64'), 'windows-x64');
  });

  it('rejects unsupported platforms', () => {
    assert.throws(
      () => detectReleasePlatform('linux', 'arm64'),
      /Self-update is not supported/,
    );
  });
});

describe('resolveReleaseAsset', () => {
  it('builds the correct raw asset names for each platform', () => {
    assert.deepStrictEqual(
      resolveReleaseAsset('v0.4.9', 'darwin', 'arm64'),
      {
        platform: 'darwin-arm64',
        binaryName: 'sac',
        assetName: 'sac-0.4.9-darwin-arm64',
        checksumName: 'sac-0.4.9-darwin-arm64.sha256',
      },
    );

    assert.deepStrictEqual(
      resolveReleaseAsset('0.4.9', 'linux', 'x64'),
      {
        platform: 'linux-x64',
        binaryName: 'sac',
        assetName: 'sac-0.4.9-linux-x64',
        checksumName: 'sac-0.4.9-linux-x64.sha256',
      },
    );

    assert.deepStrictEqual(
      resolveReleaseAsset('v0.4.9', 'win32', 'x64'),
      {
        platform: 'windows-x64',
        binaryName: 'sac.exe',
        assetName: 'sac-0.4.9-windows-x64.exe',
        checksumName: 'sac-0.4.9-windows-x64.exe.sha256',
      },
    );
  });
});

describe('resolveInstalledBinaryPath', () => {
  it('uses the running binary path when already executing a standalone binary', () => {
    assert.strictEqual(
      resolveInstalledBinaryPath({
        execPath: '/usr/local/bin/sac',
        platform: 'linux',
        pathValue: '',
      }),
      '/usr/local/bin/sac',
    );
  });

  it('resolves the first sac executable from PATH on unix-like systems', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sac-updater-path-'));
    const target = join(dir, 'sac-real');
    const link = join(dir, 'sac');

    writeFileSync(target, '#!/bin/sh\n');
    chmodSync(target, 0o755);
    symlinkSync(target, link);

    assert.strictEqual(
      resolveInstalledBinaryPath({
        execPath: '/usr/bin/node',
        platform: 'linux',
        pathValue: dir,
      }),
      realpathSync(link),
    );
  });

  it('targets sac.exe when PATH only exposes a Windows shim', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sac-updater-win-'));
    const shim = join(dir, 'sac.cmd');

    writeFileSync(shim, '@echo off\r\n');

    assert.strictEqual(
      resolveInstalledBinaryPath({
        execPath: 'C:\\Program Files\\nodejs\\node.exe',
        platform: 'win32',
        pathValue: `${dir};C:\\Windows\\System32`,
      }),
      join(dir, 'sac.exe'),
    );
  });
});
