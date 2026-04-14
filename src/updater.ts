import { execSync } from 'child_process';

const GITLAB_API = 'https://gitlab.internal.ops.haiyiai.tech/api/v4';
const PROJECT_PATH = 'seaart-infra%2Fseaart_cli';
const INSTALL_CMD = 'npm install -g git+https://gitlab.internal.ops.haiyiai.tech/seaart-infra/seaart_cli.git';

interface GitLabTag {
  name: string;
  commit: { id: string };
}

function parseVersion(v: string): number[] {
  return v.replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
}

function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest);
  const b = parseVersion(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff > 0) return true;
    if (diff < 0) return false;
  }
  return false;
}

export async function checkForUpdate(currentVersion: string): Promise<void> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    let res: Response;
    try {
      res = await fetch(
        `${GITLAB_API}/projects/${PROJECT_PATH}/repository/tags?order_by=version&sort=desc&per_page=1`,
        { signal: controller.signal },
      );
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) return;

    const tags = (await res.json()) as GitLabTag[];
    if (!tags.length) return;

    const latest = tags[0]!.name;
    if (isNewer(latest, currentVersion)) {
      process.stderr.write(
        `\n  Update available: ${currentVersion} → ${latest}\n` +
        `  Run: ${INSTALL_CMD}\n\n`,
      );
    }
  } catch {
    // network unavailable or timeout — silently skip
  }
}
