import { createHash } from 'crypto';
import { copyFileSync, chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { basename, dirname, extname, join } from 'path';
import { spawn } from 'child_process';

const GITHUB_API = 'https://api.github.com';
const DEFAULT_PUBLIC_REPO = 'duyu654/SeaArt_CLI';

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubRelease {
  tag_name: string;
  assets?: GitHubAsset[];
}

export interface ReleaseAsset {
  platform: 'darwin-arm64' | 'darwin-x64' | 'linux-x64' | 'windows-x64';
  binaryName: string;
  assetName: string;
  checksumName: string;
}

function parseVersion(v: string): number[] {
  return v.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
}

function stripVersionPrefix(v: string): string {
  return v.replace(/^v/, '');
}

function getUpdateRepo(): string {
  return process.env.SAC_UPDATE_REPO ?? DEFAULT_PUBLIC_REPO;
}

function getGithubApiRoot(): string {
  return process.env.SAC_UPDATE_API_ROOT ?? GITHUB_API;
}

export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff > 0) return true;
    if (diff < 0) return false;
  }
  return false;
}

export function detectReleasePlatform(
  platform = process.platform,
  arch = process.arch,
): ReleaseAsset['platform'] {
  if (platform === 'darwin' && arch === 'arm64') return 'darwin-arm64';
  if (platform === 'darwin' && arch === 'x64') return 'darwin-x64';
  if (platform === 'linux' && arch === 'x64') return 'linux-x64';
  if (platform === 'win32' && arch === 'x64') return 'windows-x64';

  throw new Error(
    `Self-update is not supported on this platform yet: ${platform}-${arch}.`,
  );
}

export function resolveReleaseAsset(
  version: string,
  platform = process.platform,
  arch = process.arch,
): ReleaseAsset {
  const normalizedVersion = stripVersionPrefix(version);
  const releasePlatform = detectReleasePlatform(platform, arch);
  const binaryName = releasePlatform === 'windows-x64' ? 'sac.exe' : 'sac';
  const assetName = `sac-${normalizedVersion}-${releasePlatform}${releasePlatform === 'windows-x64' ? '.exe' : ''}`;

  return {
    platform: releasePlatform,
    binaryName,
    assetName,
    checksumName: `${assetName}.sha256`,
  };
}

function looksLikeSacExecutable(file: string): boolean {
  const name = basename(file).toLowerCase();
  return name === 'sac' || name === 'sac.exe';
}

function getPathSeparator(platform: NodeJS.Platform): string {
  return platform === 'win32' ? ';' : ':';
}

function isExecutableFile(file: string, platform: NodeJS.Platform): boolean {
  try {
    const st = statSync(file);
    if (!st.isFile()) return false;
    if (platform === 'win32') return true;
    return (st.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

function maybeResolveRealPath(file: string): string {
  if (!existsSync(file)) return file;
  try {
    if (lstatSync(file).isSymbolicLink()) return realpathSync(file);
  } catch {
    return file;
  }
  return file;
}

function findExecutableOnPath(
  name: string,
  pathValue = process.env.PATH ?? '',
  platform = process.platform,
): string | null {
  const entries = pathValue.split(getPathSeparator(platform)).filter(Boolean);
  const candidates = platform === 'win32'
    ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`, `${name}.ps1`, name]
    : [name];

  for (const entry of entries) {
    for (const candidate of candidates) {
      const fullPath = join(entry, candidate);
      if (isExecutableFile(fullPath, platform)) return fullPath;
    }
  }

  return null;
}

export function resolveInstalledBinaryPath(options?: {
  execPath?: string;
  pathValue?: string;
  platform?: NodeJS.Platform;
}): string {
  const override = process.env.SAC_UPDATE_BIN_PATH;
  if (override) return override;

  const execPath = options?.execPath ?? process.execPath;
  const platform = options?.platform ?? process.platform;
  const pathValue = options?.pathValue ?? process.env.PATH ?? '';

  if (looksLikeSacExecutable(execPath)) return maybeResolveRealPath(execPath);

  const fromPath = findExecutableOnPath('sac', pathValue, platform);
  if (!fromPath) {
    throw new Error(
      'Could not locate the installed sac executable in PATH.',
    );
  }

  if (platform === 'win32') {
    const ext = extname(fromPath).toLowerCase();
    if (ext === '.cmd' || ext === '.bat' || ext === '.ps1') {
      return join(dirname(fromPath), 'sac.exe');
    }
  }

  return maybeResolveRealPath(fromPath);
}

function parseSha256(text: string): string {
  const line = text.trim().split(/\r?\n/).find(Boolean);
  if (!line) throw new Error('Received an empty checksum file from GitHub Releases.');
  const match = line.match(/^([a-fA-F0-9]{64})\s+/);
  if (!match) throw new Error(`Invalid checksum file format: ${line}`);
  return match[1].toLowerCase();
}

async function githubRequest(url: string, timeoutMs: number): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'sac-updater',
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLatestRelease(timeoutMs = 3000): Promise<GitHubRelease | null> {
  const res = await githubRequest(
    `${getGithubApiRoot()}/repos/${getUpdateRepo()}/releases/latest`,
    timeoutMs,
  );
  if (!res?.ok) return null;
  return await res.json() as GitHubRelease;
}

async function downloadText(url: string, timeoutMs: number): Promise<string> {
  const res = await githubRequest(url, timeoutMs);
  if (!res?.ok) {
    throw new Error(`Failed to download update metadata from ${url}.`);
  }
  return await res.text();
}

async function downloadFile(url: string, destination: string, timeoutMs: number): Promise<void> {
  const res = await githubRequest(url, timeoutMs);
  if (!res?.ok) {
    throw new Error(`Failed to download release asset from ${url}.`);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(destination, buf);
}

function verifyChecksum(file: string, expected: string): void {
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== expected.toLowerCase()) {
    throw new Error(
      `Checksum mismatch for ${basename(file)}. Expected ${expected}, got ${actual}.`,
    );
  }
}

function replaceBinaryUnix(downloadedFile: string, targetPath: string): void {
  mkdirSync(dirname(targetPath), { recursive: true });
  const stagingPath = join(
    dirname(targetPath),
    `.sac-update-${process.pid}-${Date.now()}${extname(targetPath)}`,
  );

  copyFileSync(downloadedFile, stagingPath);
  chmodSync(stagingPath, 0o755);
  renameSync(stagingPath, targetPath);
}

function replaceBinaryWindows(downloadedFile: string, targetPath: string): void {
  mkdirSync(dirname(targetPath), { recursive: true });

  const runningExecutable = process.execPath.toLowerCase() === targetPath.toLowerCase();
  if (!runningExecutable || !existsSync(targetPath)) {
    copyFileSync(downloadedFile, targetPath);
    return;
  }

  const stagedPath = `${targetPath}.new`;
  const scriptPath = join(
    dirname(targetPath),
    `sac-update-${Date.now()}-${process.pid}.cmd`,
  );

  copyFileSync(downloadedFile, stagedPath);

  const script = [
    '@echo off',
    'setlocal',
    ':wait_loop',
    `tasklist /FI "PID eq ${process.pid}" 2>NUL | find "${process.pid}" >NUL`,
    'if not errorlevel 1 (',
    '  ping -n 2 127.0.0.1 >NUL',
    '  goto wait_loop',
    ')',
    `move /Y "${stagedPath}" "${targetPath}" >NUL`,
    `del /F /Q "${scriptPath}" >NUL 2>&1`,
  ];

  writeFileSync(scriptPath, `${script.join('\r\n')}\r\n`);
  spawn('cmd.exe', ['/d', '/s', '/c', scriptPath], {
    detached: true,
    stdio: 'ignore',
  }).unref();
}

function replaceInstalledBinary(downloadedFile: string, targetPath: string): void {
  if (process.platform === 'win32') {
    replaceBinaryWindows(downloadedFile, targetPath);
    return;
  }

  replaceBinaryUnix(downloadedFile, targetPath);
}

function findAsset(release: GitHubRelease, name: string): GitHubAsset {
  const asset = release.assets?.find((item) => item.name === name);
  if (!asset) {
    throw new Error(
      `Release ${release.tag_name} does not contain the expected asset ${name} for this platform.`,
    );
  }
  return asset;
}

export async function checkForUpdate(currentVersion: string): Promise<void> {
  const latestRelease = await fetchLatestRelease();
  const latest = latestRelease?.tag_name;
  if (latest && isNewer(latest, currentVersion)) {
    process.stderr.write(
      `\n  Update available: ${currentVersion} → ${latest}\n` +
      '  Run: sac update\n\n',
    );
  }
}

export async function selfUpdate(currentVersion: string, opts: { quiet: boolean; force: boolean }): Promise<void> {
  const latestRelease = await fetchLatestRelease(10000);
  const latest = latestRelease?.tag_name;

  if (!latestRelease || !latest) {
    throw new Error(
      `Could not reach GitHub Releases for ${getUpdateRepo()}. Check your network or proxy settings.`,
    );
  }

  if (!opts.force && !isNewer(latest, currentVersion)) {
    if (!opts.quiet) {
      process.stdout.write(`Already up to date. (${currentVersion})\n`);
    }
    return;
  }

  const { assetName, checksumName } = resolveReleaseAsset(latest);
  const asset = findAsset(latestRelease, assetName);
  const checksumAsset = findAsset(latestRelease, checksumName);
  const targetPath = resolveInstalledBinaryPath();

  if (!opts.quiet) {
    process.stderr.write(`Updating sac: ${currentVersion} → ${latest}\n`);
    process.stderr.write(`Target platform asset: ${assetName}\n`);
    process.stderr.write(`Install target: ${targetPath}\n`);
  }

  const tmpDir = mkdtempSync(join(tmpdir(), 'sac-update-'));
  const downloadedPath = join(tmpDir, assetName);

  try {
    const checksumText = await downloadText(checksumAsset.browser_download_url, 10000);
    await downloadFile(asset.browser_download_url, downloadedPath, 30000);
    verifyChecksum(downloadedPath, parseSha256(checksumText));
    replaceInstalledBinary(downloadedPath, targetPath);
  } catch (err) {
    throw new Error(
      `Update failed: ${(err as Error).message}`,
      { cause: err },
    );
  } finally {
    try {
      if (existsSync(downloadedPath)) unlinkSync(downloadedPath);
    } catch {
      // ignore cleanup failures
    }
    rmSync(tmpDir, { recursive: true, force: true });
  }

  if (!opts.quiet) {
    if (process.platform === 'win32' && process.execPath.toLowerCase() === targetPath.toLowerCase()) {
      process.stderr.write(`Update staged. sac will finish updating after this process exits.\n`);
    } else {
      process.stderr.write(`Done. sac updated to ${latest}\n`);
    }
  }
}
