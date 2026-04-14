import { execSync } from 'child_process';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const GITLAB_API = 'https://gitlab.internal.ops.haiyiai.tech/api/v4';
const PROJECT_ID = '970';
const REPO_URL = 'https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git';

interface GitLabTag {
  name: string;
  commit: { id: string };
}

function parseVersion(v: string): number[] {
  return v.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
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

async function fetchLatestTag(timeoutMs = 3000): Promise<string | null> {
  const token = process.env.SAC_GITLAB_TOKEN;
  if (!token) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      `${GITLAB_API}/projects/${PROJECT_ID}/repository/tags?order_by=version&sort=desc&per_page=1`,
      {
        signal: controller.signal,
        headers: { 'PRIVATE-TOKEN': token },
      },
    );
    if (!res.ok) return null;
    const tags = (await res.json()) as GitLabTag[];
    return tags[0]?.name ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkForUpdate(currentVersion: string): Promise<void> {
  const latest = await fetchLatestTag();
  if (latest && isNewer(latest, currentVersion)) {
    process.stderr.write(
      `\n  Update available: ${currentVersion} → ${latest}\n` +
      `  Run: sac update\n\n`,
    );
  }
}

export async function selfUpdate(currentVersion: string, opts: { quiet: boolean; force: boolean }): Promise<void> {
  const latest = await fetchLatestTag(10000);

  if (!latest) {
    const hasToken = !!process.env.SAC_GITLAB_TOKEN;
    if (!hasToken) {
      throw new Error(
        'SAC_GITLAB_TOKEN is not set. Export your GitLab read_api token:\n' +
        '  export SAC_GITLAB_TOKEN=glpat-xxxxxxxxxxxxxxxxxxxx',
      );
    }
    throw new Error('Could not reach GitLab to check for updates. Check your network or proxy settings.');
  }

  if (!opts.force && !isNewer(latest, currentVersion)) {
    if (!opts.quiet) {
      process.stdout.write(`Already up to date. (${currentVersion})\n`);
    }
    return;
  }

  if (!opts.quiet) {
    process.stderr.write(`Updating sac: ${currentVersion} → ${latest}\n`);
  }

  // Clone the specific tag into a temp dir, then install from local path
  // This avoids npm's brittle git install flow
  const tmpDir = mkdtempSync(join(tmpdir(), 'sac-update-'));
  try {
    const stdio = opts.quiet ? 'ignore' : 'inherit';
    execSync(
      `git clone --depth 1 --branch ${latest} ${REPO_URL} ${tmpDir}`,
      { stdio },
    );
    execSync('npm uninstall -g sac-cli', { stdio: 'ignore' });
    execSync(`npm install -g --install-links ${tmpDir}`, { stdio });
  } catch (err) {
    throw new Error(
      `Update failed: ${(err as Error).message}\n` +
      `Try manually:\n  git clone --branch ${latest} ${REPO_URL} /tmp/sac && npm install -g /tmp/sac`,
      { cause: err },
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  if (!opts.quiet) {
    process.stderr.write(`Done. sac updated to ${latest}\n`);
  }
}
