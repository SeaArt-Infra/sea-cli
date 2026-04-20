import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import generateImageCommand from '../../../src/commands/generate/image.ts';
import generateVideoCommand from '../../../src/commands/generate/video.ts';
import generateAudioCommand from '../../../src/commands/generate/audio.ts';
import generate3dCommand from '../../../src/commands/generate/3d.ts';
import type { Config } from '../../../src/config/schema.ts';

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    apiKey: 'test-key',
    fileApiKey: undefined,
    configPath: '/tmp/test.json',
    multimodalBaseUrl: 'https://api.example.com',
    llmBaseUrl: 'https://api.example.com',
    output: 'json',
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
    listModels: true,
    ...overrides,
  };
}

async function captureJson(run: () => Promise<void>) {
  const logs: string[] = [];
  const orig = console.log;
  console.log = (msg: string) => { logs.push(msg); };
  try {
    await run();
  } finally {
    console.log = orig;
  }
  return JSON.parse(logs.join('')) as { providers: Array<{ provider: string; models: string[] }> };
}

describe('generate model list output', () => {
  it('generate image emits a single JSON document', async () => {
    const parsed = await captureJson(() =>
      generateImageCommand.execute(makeConfig(), makeFlags()),
    );
    assert.ok(Array.isArray(parsed.providers));
    assert.ok(parsed.providers.length > 0);
    assert.ok(parsed.providers.every((entry) => typeof entry.provider === 'string'));
  });

  it('generate video emits a single JSON document', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(makeConfig(), makeFlags()),
    );
    assert.ok(Array.isArray(parsed.providers));
    assert.ok(parsed.providers.length > 0);
    assert.ok(parsed.providers.every((entry) => Array.isArray(entry.models)));
  });

  it('generate audio emits a single JSON document', async () => {
    const parsed = await captureJson(() =>
      generateAudioCommand.execute(makeConfig(), makeFlags()),
    );
    assert.ok(Array.isArray(parsed.providers));
    assert.strictEqual(parsed.providers.length, 1);
    assert.strictEqual(parsed.providers[0]?.provider, 'audio');
  });

  it('generate 3d emits a single JSON document', async () => {
    const parsed = await captureJson(() =>
      generate3dCommand.execute(makeConfig(), makeFlags()),
    );
    assert.ok(Array.isArray(parsed.providers));
    assert.strictEqual(parsed.providers.length, 1);
    assert.strictEqual(parsed.providers[0]?.provider, 'volces');
    assert.deepStrictEqual(parsed.providers[0]?.models, ['volces_seed3d']);
  });

  it('list-models provider filter still works in JSON mode', async () => {
    const parsed = await captureJson(() =>
      generateImageCommand.execute(makeConfig(), makeFlags({ provider: 'volces' })),
    );
    assert.deepStrictEqual(parsed.providers.map((entry) => entry.provider), ['volces']);
  });
});
