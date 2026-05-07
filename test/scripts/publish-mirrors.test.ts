import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const scriptPath = join(process.cwd(), 'scripts', 'publish-mirrors.mjs');

describe('publish-mirrors script', () => {
  it('defaults to the private GitLab source remote and public GitHub mirror', () => {
    const source = readFileSync(scriptPath, 'utf8');

    assert.match(source, /process\.env\.SAC_GITLAB_REMOTE \?\? 'gitlab'/);
    assert.match(source, /process\.env\.SAC_GITHUB_REMOTE \?\? 'git@github\.com:duyu654\/SeaArt_CLI\.git'/);
    assert.doesNotMatch(source, /SeaVerseAI\/sea-cli/);
  });

  it('masks token-bearing HTTPS remotes before logging them', () => {
    const source = readFileSync(scriptPath, 'utf8');

    assert.match(source, /function maskRemote\(remote\)/);
    assert.match(source, /maskRemote\(githubRemote\)/);
  });
});
