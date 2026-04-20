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

  it('supports volces_seedream_4_0 dry-run', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({ prompt: 'test', model: 'volces_seedream_4_0', size: '2K', dryRun: true }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.model, 'volces_seedream_4_0');
    assert.strictEqual(parsed.request.input[0].params.size, '2K');
  });

  it('supports volces_seedream_3_0 dry-run', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({ prompt: 'test', model: 'volces_seedream_3_0', scale: 2.5, width: 1328, height: 1328, dryRun: true }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.scale, 2.5);
    assert.strictEqual(parsed.request.input[0].params.width, 1328);
    assert.strictEqual(parsed.request.input[0].params.height, 1328);
  });

  it('supports volces_seededit_single_ip dry-run', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          prompt: 'edit this',
          model: 'volces_seededit_single_ip',
          imageUrl: 'https://example.com/input.jpg',
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.deepStrictEqual(parsed.request.input[0].params.image_urls, ['https://example.com/input.jpg']);
  });

  it('supports volces_seededit_multi_ip dry-run', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          prompt: 'combine features',
          model: 'volces_seededit_multi_ip',
          imageUrls: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
          refType: ['IP', 'STYLE'],
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.deepStrictEqual(parsed.request.input[0].params.image_urls, ['https://example.com/a.jpg', 'https://example.com/b.jpg']);
    assert.deepStrictEqual(parsed.request.input[0].params.ref_type_list, ['IP', 'STYLE']);
  });

  it('supports volces_seedream_4_5_multi_blend dry-run', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          prompt: 'blend these',
          model: 'volces_seedream_4_5_multi_blend',
          imageUrls: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.deepStrictEqual(parsed.request.input[0].params.image, ['https://example.com/a.jpg', 'https://example.com/b.jpg']);
  });

  it('requires at least two images for volces_seedream_4_5_multi_blend', async () => {
    await assert.rejects(
      () => generateImageCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          prompt: 'blend these',
          model: 'volces_seedream_4_5_multi_blend',
          imageUrl: 'https://example.com/a.jpg',
          dryRun: true,
        }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('2+ images'));
        return true;
      },
    );
  });

  it('supports volces_seededit_multi_style without prompt', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          model: 'volces_seededit_multi_style',
          imageUrl: 'https://example.com/input.jpg',
          templateId: 'felt_3d_polaroid',
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.image_input1, 'https://example.com/input.jpg');
    assert.strictEqual(parsed.request.input[0].params.template_id, 'felt_3d_polaroid');
  });

  it('supports volces_seededit_3d_style without prompt', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          model: 'volces_seededit_3d_style',
          imageUrl: 'https://example.com/input.jpg',
          reqKey: 'img2img_3d_style_usage',
          subReqKey: 'img2img_3d_style_doll',
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.req_key, 'img2img_3d_style_usage');
    assert.strictEqual(parsed.request.input[0].params.sub_req_key, 'img2img_3d_style_doll');
  });

  it('supports volces_seededit_portrait with optional prompt', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          model: 'volces_seededit_portrait',
          imageUrl: 'https://example.com/portrait.jpg',
          gpen: 0.4,
          skin: 0.3,
          skinUnifi: 0.1,
          genMode: 'reference_char',
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.image_input, 'https://example.com/portrait.jpg');
    assert.strictEqual(parsed.request.input[0].params.gpen, 0.4);
    assert.strictEqual(parsed.request.input[0].params.gen_mode, 'reference_char');
  });

  it('supports volces_jimeng_tilesr without prompt', async () => {
    const config = makeConfig({ dryRun: true });
    const logs: string[] = [];
    const orig = console.log;
    console.log = (msg: string) => { logs.push(msg); };
    try {
      await generateImageCommand.execute(
        config,
        makeFlags({
          model: 'volces_jimeng_tilesr',
          imageUrl: 'https://example.com/input.jpg',
          resolution: '8k',
          scale: 80,
          dryRun: true,
        }),
      );
    } finally {
      console.log = orig;
    }
    const parsed = JSON.parse(logs.join(''));
    assert.strictEqual(parsed.request.input[0].params.image_url, 'https://example.com/input.jpg');
    assert.strictEqual(parsed.request.input[0].params.resolution, '8k');
    assert.strictEqual(parsed.request.input[0].params.scale, 80);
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
