import { execSync } from 'child_process';

const GITLAB_API = 'https://gitlab.internal.ops.haiyiai.tech/api/v4';
const PROJECT_ID = '970';
const REPO_URL = 'git+https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git';
const INSTALL_CMD = `npm install -g ${REPO_URL}`;
// read_api only token, safe to bundle
const DEFAULT_GITLAB_TOKEN = 'glpat-i_ZRoWgUpNTo48G_Cobz';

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
  const token = process.env.SAC_GITLAB_TOKEN ?? DEFAULT_GITLAB_TOKEN;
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

  try {
    // uninstall first to avoid ENOTEMPTY on npm global package rename
    execSync('npm uninstall -g sac-cli', { stdio: 'ignore' });
    execSync(INSTALL_CMD, { stdio: opts.quiet ? 'ignore' : 'inherit' });
  } catch {
    throw new Error(`Update failed. Try running manually:\n  npm uninstall -g sac-cli && ${INSTALL_CMD}`);
  }

  if (!opts.quiet) {
    process.stderr.write(`Done. sac updated to ${latest}\n`);
  }
}
