#!/usr/bin/env node

import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const releaseDir = fileURLToPath(new URL('../dist/release/', import.meta.url));
const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const skipBuild = args.has('--skip-build');
const skipGitlab = args.has('--skip-gitlab');
const skipGithub = args.has('--skip-github');
const skipRelease = args.has('--skip-release');

const gitlabRemote = process.env.SAC_GITLAB_REMOTE ?? 'gitlab';
const githubRemote = process.env.SAC_GITHUB_REMOTE ?? 'git@github.com:SeaVerseAI/sea-cli.git';
const publicGitUserName = process.env.SAC_PUBLIC_GIT_USER_NAME ?? 'sac release bot';
const publicGitUserEmail = process.env.SAC_PUBLIC_GIT_USER_EMAIL ?? 'sac-release-bot@local';
const versionTag = `v${pkg.version}`;
const publicDescription =
  process.env.SAC_PUBLIC_DESCRIPTION ??
  `SeaArt CLI binary-only public mirror. Current release ${versionTag}.`;
const sourceBranch = currentBranch();
const sourceCommit = runCapture('git', ['rev-parse', 'HEAD']);
const sourceCommitShort = sourceCommit.slice(0, 7);

function fail(message) {
  throw new Error(message);
}

function run(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: projectRoot,
    stdio: 'inherit',
    env: process.env,
    ...options,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function runCapture(cmd, cmdArgs, options = {}) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd: projectRoot,
    encoding: 'utf8',
    env: process.env,
    ...options,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    fail((result.stderr || result.stdout || `${cmd} failed`).trim());
  }
  return result.stdout.trim();
}

function currentBranch() {
  const branch = runCapture('git', ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch || branch === 'HEAD') {
    fail('Current HEAD is detached. Check out a branch before publishing mirrors.');
  }
  return branch;
}

function ensureCleanWorktree() {
  const status = runCapture('git', ['status', '--short']);
  if (status) {
    fail('Working tree is not clean. Commit or stash changes before publishing mirrors.');
  }
}

function resolveGithubRepoSlug() {
  const explicit = process.env.GITHUB_REPOSITORY;
  if (explicit) return explicit;

  const remote = githubRemote;
  const match = remote.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/);
  if (match) return match[1];

  fail(
    'Unable to infer GitHub repository from SAC_GITHUB_REMOTE. ' +
    'Set GITHUB_REPOSITORY=owner/repo.',
  );
}

function maskRemote(remote) {
  return remote.replace(/(https?:\/\/)([^/@]+)@/i, '$1***@');
}

async function githubRequest(repoSlug, path, init = {}) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.warn(`Skipping GitHub metadata update for ${repoSlug}: GITHUB_TOKEN is not set.`);
    return null;
  }

  const res = await fetch(`https://api.github.com/repos/${repoSlug}${path}`, {
    ...init,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'sac-mirror-publisher',
      ...init.headers,
    },
  });

  if (!res.ok) {
    const text = await res.text();
    fail(`GitHub API ${res.status} ${res.statusText}: ${text}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

async function updateGithubMetadata(repoSlug) {
  if (skipRelease || dryRun) return;

  await githubRequest(repoSlug, '', {
    method: 'PATCH',
    body: JSON.stringify({
      description: publicDescription,
      homepage: `https://github.com/${repoSlug}/releases/tag/${versionTag}`,
    }),
  });
}

function ensureReleaseArtifacts() {
  const expected = [
    `sac-${pkg.version}-darwin-arm64`,
    `sac-${pkg.version}-darwin-x64`,
    `sac-${pkg.version}-linux-x64`,
    `sac-${pkg.version}-windows-x64.exe`,
  ];

  for (const name of expected) {
    if (!existsSync(join(releaseDir, name))) {
      fail(`Missing release artifact: dist/release/${name}`);
    }
  }
}

function buildArtifacts() {
  if (skipBuild) {
    ensureReleaseArtifacts();
    return;
  }

  run('npm', ['run', 'build:release:all']);
  run('npm', ['run', 'release:compress']);
  run('npm', ['run', 'release:checksums']);
}

function pushGitlab(branch) {
  if (skipGitlab) return;

  console.log(`Pushing full source to ${gitlabRemote}:${branch}`);
  if (!dryRun) {
    run('git', ['push', gitlabRemote, branch]);
    run('git', ['push', gitlabRemote, '--tags']);
  }
}

function renderPublicTemplate(name, repoSlug) {
  const raw = readFileSync(join(publicDir, name), 'utf8');
  return raw
    .replaceAll('{{VERSION}}', pkg.version)
    .replaceAll('{{REPO_SLUG}}', repoSlug);
}

function preparePublicTree(root, repoSlug) {
  writeFileSync(join(root, 'README.md'), renderPublicTemplate('README.md', repoSlug));
  writeFileSync(join(root, 'SKILL.md'), renderPublicTemplate('SKILL.md', repoSlug));
  writeFileSync(join(root, 'CLAUDE.md'), renderPublicTemplate('CLAUDE.md', repoSlug));
  writeFileSync(join(root, 'install.sh'), renderPublicTemplate('install.sh', repoSlug));
  chmodSync(join(root, 'install.sh'), 0o755);
  writeFileSync(join(root, 'VERSION'), `${pkg.version}\n`);
  writeFileSync(join(root, 'SOURCE_COMMIT'), `${sourceCommit}\n`);
  writeFileSync(
    join(root, 'MIRROR.json'),
    `${JSON.stringify({
      version: pkg.version,
      tag: versionTag,
      source_branch: sourceBranch,
      source_commit: sourceCommit,
      github_repo: repoSlug,
    }, null, 2)}\n`,
  );
}

function clearDirPreservingGit(root) {
  for (const entry of readdirSync(root)) {
    if (entry === '.git') continue;
    rmSync(join(root, entry), { recursive: true, force: true });
  }
}

function gitIn(dir, args, options = {}) {
  const result = spawnSync('git', ['-c', 'credential.helper=', ...args], {
    cwd: dir,
    stdio: 'inherit',
    env: { ...process.env, GIT_ASKPASS: 'echo', GIT_TERMINAL_PROMPT: '0' },
    ...options,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function gitCaptureIn(dir, args) {
  const result = spawnSync('git', args, {
    cwd: dir,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.error) throw result.error;
  return {
    status: result.status ?? 1,
    stdout: result.stdout.trim(),
    stderr: result.stderr.trim(),
  };
}

async function pushGithubPublicMirror() {
  if (skipGithub) return;

  const tempRoot = mkdtempSync(join(tmpdir(), 'sac-public-'));
  const cloneDir = join(tempRoot, 'repo');
  const repoSlug = resolveGithubRepoSlug();

  await updateGithubMetadata(repoSlug);

  console.log(`Preparing public mirror from ${maskRemote(githubRemote)}`);
  gitIn(projectRoot, ['clone', githubRemote, cloneDir]);

  const hasHead = gitCaptureIn(cloneDir, ['rev-parse', '--verify', 'HEAD']).status === 0;
  if (!hasHead) {
    gitIn(cloneDir, ['checkout', '--orphan', 'main']);
  } else {
    gitIn(cloneDir, ['checkout', '-B', 'main']);
  }

  if (hasHead && !skipRelease && !dryRun) {
    run('npm', ['run', 'release:publish'], {
      env: {
        ...process.env,
        GITHUB_REPOSITORY: repoSlug,
        RELEASE_TAG: versionTag,
      },
    });
  }

  clearDirPreservingGit(cloneDir);
  preparePublicTree(cloneDir, repoSlug);

  gitIn(cloneDir, ['config', 'user.name', publicGitUserName]);
  gitIn(cloneDir, ['config', 'user.email', publicGitUserEmail]);
  gitIn(cloneDir, ['add', '.']);

  const status = gitCaptureIn(cloneDir, ['status', '--short']);
  if (!status.stdout) {
    console.log('Public mirror has no changes.');
    rmSync(tempRoot, { recursive: true, force: true });
    return;
  }

  gitIn(cloneDir, ['commit', '-m', `public mirror ${versionTag} (${sourceCommitShort})`]);
  gitIn(cloneDir, ['tag', '-f', versionTag]);

  if (!dryRun) {
    gitIn(cloneDir, ['push', 'origin', 'main', '--force']);
    gitIn(cloneDir, ['push', 'origin', versionTag, '--force']);
  }

  if (dryRun) {
    console.log(`Dry-run: public mirror prepared at ${cloneDir}`);
  } else {
    rmSync(tempRoot, { recursive: true, force: true });
  }

  if (skipRelease) return;
  if (hasHead) return;
  if (dryRun) {
    console.log(`Dry-run: would publish release assets to ${repoSlug}`);
    return;
  }

  run('npm', ['run', 'release:publish'], {
    env: {
      ...process.env,
      GITHUB_REPOSITORY: repoSlug,
      RELEASE_TAG: versionTag,
    },
  });
}

ensureCleanWorktree();
buildArtifacts();
pushGitlab(sourceBranch);
await pushGithubPublicMirror();
