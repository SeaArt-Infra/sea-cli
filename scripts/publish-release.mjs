#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API_ROOT = 'https://api.github.com';
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function fail(message) {
  throw new Error(message);
}

function parseBooleanEnv(name, defaultValue = false) {
  const value = process.env[name];
  if (value == null || value === '') return defaultValue;
  return value === '1' || value.toLowerCase() === 'true';
}

function defaultReleaseBody(tag) {
  return [
    `SeaArt CLI binary-only release ${tag}.`,
    '',
    'Install from the public mirror:',
    '',
    '```bash',
    'bash install.sh',
    'source ./.sac-env',
    'sac --version',
    '```',
    '',
    'This release ships standalone binaries only. Source code is not included in the public mirror.',
  ].join('\n');
}

function normalizeTag(tag) {
  if (!tag) return `v${pkg.version}`;
  return tag.startsWith('v') ? tag : `v${tag}`;
}

function resolveReleaseDir() {
  const custom = process.env.RELEASE_DIR;
  if (!custom) {
    return fileURLToPath(new URL('../dist/release/', import.meta.url));
  }

  return isAbsolute(custom) ? custom : resolve(process.cwd(), custom);
}

function resolveRepoSlug() {
  const explicit = process.env.GITHUB_REPOSITORY;
  if (explicit) return explicit;

  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
    cwd: projectRoot,
    encoding: 'utf8',
  }).trim();

  const httpsMatch = remote.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/);
  if (httpsMatch) return httpsMatch[1];

  fail(
    'Unable to infer GitHub repository from git remote. Set GITHUB_REPOSITORY=owner/repo.',
  );
}

function resolveAssets() {
  const releaseDir = resolveReleaseDir();
  const files = readdirSync(releaseDir)
    .map((name) => join(releaseDir, name))
    .filter((path) => statSync(path).isFile())
    .filter((path) => !path.endsWith('.DS_Store'))
    .sort((a, b) => basename(a).localeCompare(basename(b)));

  if (files.length === 0) {
    fail('No release artifacts found in dist/release. Build them before publishing.');
  }

  return files;
}

function requireGithubToken() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    fail('GITHUB_TOKEN is required for publishing releases.');
  }
  return token;
}

async function githubRequest(url, init = {}) {
  const token = requireGithubToken();

  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'sac-release-publisher',
    ...init.headers,
  };

  const res = await fetch(url, {
    ...init,
    headers,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API ${res.status} ${res.statusText}: ${text}`);
  }

  if (res.status === 204) return null;
  return res.json();
}

async function findRelease(repo, tag) {
  const token = requireGithubToken();
  const res = await fetch(`${API_ROOT}/repos/${repo}/releases/tags/${tag}`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'sac-release-publisher',
    },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API ${res.status} ${res.statusText}: ${text}`);
  }
  return res.json();
}

async function upsertRelease(repo, tag, name) {
  const body = process.env.RELEASE_BODY ?? defaultReleaseBody(tag);
  const draft = parseBooleanEnv('RELEASE_DRAFT', false);
  const prerelease = parseBooleanEnv('RELEASE_PRERELEASE', false);
  const makeLatest = process.env.RELEASE_LATEST ?? 'true';
  const existing = await findRelease(repo, tag);

  if (existing) {
    return githubRequest(`${API_ROOT}/repos/${repo}/releases/${existing.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag_name: tag,
        name,
        body,
        draft,
        prerelease,
        make_latest: makeLatest,
      }),
    });
  }

  return githubRequest(`${API_ROOT}/repos/${repo}/releases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: tag,
      name,
      body,
      draft,
      prerelease,
      make_latest: makeLatest,
    }),
  });
}

async function deleteAsset(repo, assetId) {
  await githubRequest(`${API_ROOT}/repos/${repo}/releases/assets/${assetId}`, {
    method: 'DELETE',
  });
}

async function uploadAsset(uploadUrl, filePath) {
  const name = basename(filePath);
  const content = readFileSync(filePath);
  const url = `${uploadUrl}?name=${encodeURIComponent(name)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${requireGithubToken()}`,
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(content.length),
      'User-Agent': 'sac-release-publisher',
    },
    body: content,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Asset upload failed for ${name}: ${res.status} ${res.statusText}: ${text}`);
  }
}

const tag = normalizeTag(process.env.RELEASE_TAG ?? process.argv[2]);
const releaseName = process.env.RELEASE_NAME ?? tag;
const repo = resolveRepoSlug();
const files = resolveAssets();

const release = await upsertRelease(repo, tag, releaseName);
const uploadUrl = String(release.upload_url).replace(/\{.*$/, '');

for (const asset of release.assets ?? []) {
  if (files.some((file) => basename(file) === asset.name)) {
    await deleteAsset(repo, asset.id);
  }
}

for (const file of files) {
  await uploadAsset(uploadUrl, file);
  console.log(`Uploaded ${basename(file)}`);
}

console.log(`Published ${tag} to ${repo}`);
