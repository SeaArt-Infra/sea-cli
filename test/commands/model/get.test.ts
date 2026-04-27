import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import modelGetCommand from '../../../src/commands/model/get.ts';
import type { Config } from '../../../src/config/schema.ts';
import { CLIError } from '../../../src/errors/base.ts';
import { ExitCode } from '../../../src/errors/codes.ts';

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    apiKey: undefined,
    fileApiKey: undefined,
    configPath: '/tmp/test.json',
    multimodalBaseUrl: 'https://api.example.com',
    llmBaseUrl: 'https://api.example.com',
    output: 'text',
    timeout: 10,
    verbose: false,
    quiet: true,
    noColor: true,
    yes: false,
    dryRun: false,
    nonInteractive: true,
    async: false,
    ...overrides,
  };
}

function makeFlags(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    quiet: true,
    verbose: false,
    noColor: true,
    yes: false,
    dryRun: false,
    help: false,
    nonInteractive: true,
    async: false,
    ...overrides,
  };
}

const originalFetch = globalThis.fetch;
const originalWrite = process.stdout.write;

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.stdout.write = originalWrite;
});

describe('model get command', () => {
  it('requires a model id positional argument', async () => {
    await assert.rejects(
      () => modelGetCommand.execute(makeConfig(), makeFlags({ _positional: [] })),
      (err: unknown) => {
        assert.ok(err instanceof CLIError);
        assert.strictEqual(err.exitCode, ExitCode.USAGE);
        assert.match(err.message, /Model name is required/);
        assert.match(err.hint ?? '', /sac model get <model>/);
        return true;
      },
    );
  });

  it('writes the raw skill markdown to stdout and URL-encodes the model id', async () => {
    let requestedUrl = '';
    const chunks: string[] = [];

    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(String(chunk));
      return true;
    }) as typeof process.stdout.write;

    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrl = String(input);
      return new Response('# Model Skill\n\nBody Template...', {
        status: 200,
        headers: { 'Content-Type': 'text/markdown' },
      });
    }) as typeof fetch;

    await modelGetCommand.execute(
      makeConfig(),
      makeFlags({ _positional: ['kling v3/i2v'] }),
    );

    assert.strictEqual(chunks.join(''), '# Model Skill\n\nBody Template...');
    const url = new URL(requestedUrl);
    assert.strictEqual(url.origin, 'http://127.0.0.1:8765');
    assert.strictEqual(url.pathname, '/query');
    assert.strictEqual(url.searchParams.get('model'), 'kling v3/i2v');
  });

  it('returns a not-found error when the model is missing', async () => {
    globalThis.fetch = (async () => new Response('Not found', { status: 404 })) as typeof fetch;

    await assert.rejects(
      () => modelGetCommand.execute(makeConfig(), makeFlags({ _positional: ['missing_model'] })),
      (err: unknown) => {
        assert.ok(err instanceof CLIError);
        assert.strictEqual(err.exitCode, ExitCode.GENERAL);
        assert.match(err.message, /Model "missing_model" not found/);
        assert.match(err.hint ?? '', /sac model search/);
        return true;
      },
    );
  });

  it('fails with a network error when the local skill server is unreachable', async () => {
    globalThis.fetch = (async () => {
      throw new Error('connect ECONNREFUSED');
    }) as typeof fetch;

    await assert.rejects(
      () => modelGetCommand.execute(makeConfig(), makeFlags({ _positional: ['kling_v3'] })),
      (err: unknown) => {
        assert.ok(err instanceof CLIError);
        assert.strictEqual(err.exitCode, ExitCode.NETWORK);
        assert.match(err.message, /Cannot reach local skill server/);
        assert.match(err.hint ?? '', /model_skills_server\.py/);
        return true;
      },
    );
  });

  it('fails clearly when the skill server returns a non-404 error', async () => {
    globalThis.fetch = (async () => new Response('oops', { status: 500 })) as typeof fetch;

    await assert.rejects(
      () => modelGetCommand.execute(makeConfig(), makeFlags({ _positional: ['kling_v3'] })),
      (err: unknown) => {
        assert.ok(err instanceof CLIError);
        assert.strictEqual(err.exitCode, ExitCode.GENERAL);
        assert.match(err.message, /HTTP 500/);
        return true;
      },
    );
  });
});
