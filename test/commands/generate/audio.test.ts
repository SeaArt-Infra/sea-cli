import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import generateAudioCommand from '../../../src/commands/generate/audio.ts';
import { DEFAULT_AUDIO_MODEL } from '../../../src/commands/generate/audio.ts';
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

describe('generate audio command', () => {
  it('uses the built-in default model when --model is omitted', async () => {
    const parsed = await captureJson(() =>
      generateAudioCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          prompt: 'epic orchestral sci-fi theme',
          dryRun: true,
        }),
      ),
    );

    assert.strictEqual(parsed.request.model, DEFAULT_AUDIO_MODEL);
  });

  it('requires prompt for lyria_3_pro_preview', async () => {
    await assert.rejects(
      () => generateAudioCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({ model: 'lyria_3_pro_preview', dryRun: true }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('prompt'));
        return true;
      },
    );
  });

  it('supports kling_video_to_audio dry-run', async () => {
    const parsed = await captureJson(() =>
      generateAudioCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'kling_video_to_audio',
          videoUrl: 'https://example.com/clip.mp4',
          soundEffectPrompt: 'rain and city ambience',
          bgmPrompt: 'warm piano',
          asmrMode: true,
          externalTaskId: 'audio-001',
          dryRun: true,
        }),
      ),
    );

    const params = parsed.request.input[0].params;
    assert.strictEqual(parsed.request.model, 'kling_video_to_audio');
    assert.strictEqual(params.video_url, 'https://example.com/clip.mp4');
    assert.strictEqual(params.sound_effect_prompt, 'rain and city ambience');
    assert.strictEqual(params.bgm_prompt, 'warm piano');
    assert.strictEqual(params.asmr_mode, true);
    assert.strictEqual(params.external_task_id, 'audio-001');
  });

  it('rejects prompt for kling_video_to_audio', async () => {
    await assert.rejects(
      () => generateAudioCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'kling_video_to_audio',
          prompt: 'not allowed',
          videoUrl: 'https://example.com/clip.mp4',
          dryRun: true,
        }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('does not use --prompt'));
        return true;
      },
    );
  });

  it('requires video input for kling_video_to_audio', async () => {
    await assert.rejects(
      () => generateAudioCommand.execute(
        makeConfig({ dryRun: true }),
        makeFlags({
          model: 'kling_video_to_audio',
          soundEffectPrompt: 'rain and city ambience',
          dryRun: true,
        }),
      ),
      (err: unknown) => {
        assert.ok(err instanceof Error);
        assert.ok(err.message.includes('--video-id'));
        assert.ok(err.message.includes('--video-url'));
        return true;
      },
    );
  });
});
