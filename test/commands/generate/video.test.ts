import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import generateVideoCommand from '../../../src/commands/generate/video.ts';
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

async function captureJson(run: () => Promise<void>) {
  const logs: string[] = [];
  const orig = console.log;
  console.log = (msg: string) => { logs.push(msg); };
  try {
    await run();
  } finally {
    console.log = orig;
  }
  return JSON.parse(logs.join('')) as { request: Record<string, unknown> };
}

describe('generate video command', () => {
  it('requires prompt for volces_seedance_3_0', async () => {
    await assert.rejects(
      () => generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({ model: 'volces_seedance_3_0', dryRun: true }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('prompt'));
        return true;
      },
    );
  });

  it('supports volces_seedance_3_0 dry-run', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_seedance_3_0',
          prompt: 'mist over a lake at sunrise',
          resolution: '720p',
          fps: 24,
          returnLastFrame: true,
          dryRun: true,
        }),
      ),
    );

    assert.strictEqual(parsed.request.model, 'volces_seedance_3_0');
    assert.deepStrictEqual(parsed.request.input[0].params.content, [
      { type: 'text', text: 'mist over a lake at sunrise' },
    ]);
    assert.strictEqual(parsed.request.input[0].params.framespersecond, 24);
    assert.strictEqual(parsed.request.input[0].params.return_last_frame, true);
  });

  it('supports volces_seedance_3_0_pro without prompt when image is provided', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_seedance_3_0_pro',
          imageUrl: 'https://example.com/first.jpg',
          imageTailUrl: 'https://example.com/last.jpg',
          resolution: '720p',
          dryRun: true,
        }),
      ),
    );

    assert.strictEqual(parsed.request.input[0].params.content.length, 2);
    assert.deepStrictEqual(parsed.request.input[0].params.content[0], {
      type: 'image_url',
      image_url: { url: 'https://example.com/first.jpg' },
      role: 'first_frame',
    });
    assert.deepStrictEqual(parsed.request.input[0].params.content[1], {
      type: 'image_url',
      image_url: { url: 'https://example.com/last.jpg' },
      role: 'last_frame',
    });
  });

  it('supports volces_seedance_2_0 with mixed reference inputs', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_seedance_2_0',
          prompt: 'turn this into a cinematic trailer',
          imageUrl: 'https://example.com/first.jpg',
          imageTailUrl: 'https://example.com/last.jpg',
          imageUrls: ['https://example.com/ref1.jpg', 'https://example.com/ref2.jpg'],
          videoUrl: 'https://example.com/ref.mp4',
          audioUrl: 'https://example.com/ref.mp3',
          serviceTier: 'flex',
          audio: true,
          dryRun: true,
        }),
      ),
    );

    const params = parsed.request.input[0].params;
    assert.strictEqual(params.service_tier, 'flex');
    assert.strictEqual(params.generate_audio, true);
    assert.strictEqual(params.content.length, 7);
    assert.deepStrictEqual(params.content[1], {
      type: 'image_url',
      image_url: { url: 'https://example.com/first.jpg' },
      role: 'first_frame',
    });
    assert.deepStrictEqual(params.content[5], {
      type: 'video_url',
      video_url: { url: 'https://example.com/ref.mp4' },
      role: 'reference_video',
    });
  });

  it('requires --image-url for volces_seedance_30_i2v', async () => {
    await assert.rejects(
      () => generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({ model: 'volces_seedance_30_i2v', dryRun: true }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('--image-url'));
        return true;
      },
    );
  });

  it('supports volces_seedance_pro_fast with --frames', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_seedance_pro_fast',
          prompt: 'camera pushes in slowly',
          imageUrl: 'https://example.com/first.jpg',
          frames: 57,
          cameraFixed: true,
          dryRun: true,
        }),
      ),
    );

    const params = parsed.request.input[0].params;
    assert.strictEqual(params.frames, 57);
    assert.strictEqual(params.camerafixed, true);
    assert.strictEqual(params.content.length, 2);
  });

  it('rejects --frames together with --duration for volces_seedance_pro_fast', async () => {
    await assert.rejects(
      () => generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_seedance_pro_fast',
          prompt: 'slow pan',
          frames: 57,
          duration: 3,
          dryRun: true,
        }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('--frames'));
        return true;
      },
    );
  });

  it('requires --draft-task-id for volces_draft_video', async () => {
    await assert.rejects(
      () => generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({ model: 'volces_draft_video', dryRun: true }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('--draft-task-id'));
        return true;
      },
    );
  });

  it('supports volces_jimeng_dream_actor_m2 without prompt', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_jimeng_dream_actor_m2',
          imageUrl: 'https://example.com/actor.png',
          videoUrl: 'https://example.com/template.mp4',
          dryRun: true,
        }),
      ),
    );

    assert.strictEqual(parsed.request.input[0].params.image_url, 'https://example.com/actor.png');
    assert.strictEqual(parsed.request.input[0].params.video_url, 'https://example.com/template.mp4');
  });

  it('supports volces_realman_avatar_picture_omni_v15 optional prompt and masks', async () => {
    const parsed = await captureJson(() =>
      generateVideoCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'volces_realman_avatar_picture_omni_v15',
          imageUrl: 'https://example.com/avatar.png',
          audioUrl: 'https://example.com/voice.mp3',
          maskUrls: ['https://example.com/m1.png', 'https://example.com/m2.png'],
          prompt: 'make the speaker smile gently',
          peFastMode: true,
          dryRun: true,
        }),
      ),
    );

    const params = parsed.request.input[0].params;
    assert.deepStrictEqual(params.mask_url, ['https://example.com/m1.png', 'https://example.com/m2.png']);
    assert.strictEqual(params.prompt, 'make the speaker smile gently');
    assert.strictEqual(params.pe_fast_mode, true);
  });
});
