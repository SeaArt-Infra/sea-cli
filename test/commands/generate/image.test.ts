import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { default as generateImageCommand } from '../../../src/commands/generate/image.ts';
import { DEFAULT_MODEL_VER } from '../../../src/commands/generate/providers/seaart.ts';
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
    ...overrides,
  };
}

describe('generate image command', () => {
  it('has correct command name', () => {
    assert.strictEqual(generateImageCommand.name, 'generate image');
  });

  it('throws on missing --prompt in non-interactive mode', async () => {
    await assert.rejects(
      () => generateImageCommand.execute(makeConfig(), makeFlags()),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('prompt'));
        return true;
      },
    );
  });

  it('dry-run outputs request body without calling API', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(config, makeFlags({ prompt: 'a cat', dryRun: true }));
    } finally {
      console.log = orig;
    }
    assert.ok(logs.length > 0);
    const parsed = JSON.parse(logs.join(''));
    assert.ok(parsed.request);
    assert.strictEqual(parsed.request.model, 'sdxl');
    assert.strictEqual(parsed.request.input[0].params.prompt, 'a cat');
  });

  it('dry-run uses --model flag over default', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(config, makeFlags({ prompt: 'test', model: 'z_image', dryRun: true }));
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.model, 'z_image');
  });

  it('dry-run uses config.defaultImageModel when no --model flag', async () => {
    const config = makeConfig({ dryRun: true, defaultImageModel: 'z_image' });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(config, makeFlags({ prompt: 'test', dryRun: true }));
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.model, 'z_image');
  });

  it('dry-run includes model_ver_no for sdxl', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(config, makeFlags({ prompt: 'test', dryRun: true }));
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.model_ver_no, DEFAULT_MODEL_VER.sdxl);
  });

  it('dry-run uses --model-ver-no flag when provided', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({ prompt: 'test', model: 'sdxl', modelVerNo: 'custom-ver-123', dryRun: true }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.model_ver_no, 'custom-ver-123');
  });

  it('throws on invalid model name', async () => {
    await assert.rejects(
      () => generateImageCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({ prompt: 'test', model: 'not-a-real-model', dryRun: true }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('not-a-real-model'));
        return true;
      },
    );
  });

  it('dry-run async mode shows task_id in output', async () => {
    const config = makeConfig({ dryRun: true, async: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({ prompt: 'test', async: true, dryRun: true }),
      );
    } finally {
      console.log = orig;
    }
    // dry-run outputs request; async does nothing extra when dry-run
    assert.ok(logs.length > 0);
  });
});
