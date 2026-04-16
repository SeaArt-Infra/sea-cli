import { CLIError } from '../../../errors/base';
import { ExitCode } from '../../../errors/codes';
import type { GlobalFlags } from '../../../types/flags';
import { registerProvider } from './store';

// ── Model lists ──────────────────────────────────────────────────────────────

const T2V_MODELS = [
  'vidu_q3_pro',
] as const;

const I2V_MODELS = [
  'vidu_q3_pro_i2v',
] as const;

const REF_MODELS = [
  'vidu_q3_reference',
] as const;

// ── Text-to-video ─────────────────────────────────────────────────────────────

registerProvider({
  provider: 'vidu',
  category: 'video',
  models: T2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const params: Record<string, unknown> = { prompt };

    if (flags.duration)           params['duration']           = flags.duration as number;
    if (flags.resolution)         params['resolution']         = flags.resolution as string;
    if (flags.seed !== undefined)  params['seed']              = flags.seed as number;
    if (flags.aspectRatio)         params['aspect_ratio']      = flags.aspectRatio as string;
    if (flags.movementAmplitude)   params['movement_amplitude'] = flags.movementAmplitude as string;
    if (flags.audio !== undefined) params['audio']             = flags.audio as boolean;
    if (flags.bgm !== undefined)   params['bgm']               = flags.bgm as boolean;

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// ── Image-to-video ────────────────────────────────────────────────────────────

registerProvider({
  provider: 'vidu',
  category: 'video',
  models: I2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const imageUrl = flags.imageUrl as string | undefined;
    if (!imageUrl) {
      throw new CLIError(
        `Model "${model}" requires --image-url (first-frame image).`,
        ExitCode.USAGE,
      );
    }

    const params: Record<string, unknown> = {
      prompt,
      images: [imageUrl],
    };

    if (flags.duration)           params['duration']           = flags.duration as number;
    if (flags.resolution)         params['resolution']         = flags.resolution as string;
    if (flags.seed !== undefined)  params['seed']              = flags.seed as number;
    if (flags.movementAmplitude)   params['movement_amplitude'] = flags.movementAmplitude as string;
    if (flags.audio !== undefined) params['audio']             = flags.audio as boolean;
    if (flags.bgm !== undefined)   params['bgm']               = flags.bgm as boolean;

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// ── Reference-to-video ────────────────────────────────────────────────────────

registerProvider({
  provider: 'vidu',
  category: 'video',
  models: REF_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const params: Record<string, unknown> = { prompt };

    const imageUrls = flags.imageUrls as string[] | string | undefined;
    if (imageUrls) {
      params['images'] = Array.isArray(imageUrls) ? imageUrls : [imageUrls];
    } else if (flags.imageUrl) {
      params['images'] = [flags.imageUrl as string];
    }

    const sounds = flags.sounds as string[] | string | undefined;
    if (sounds) {
      params['sounds'] = Array.isArray(sounds) ? sounds : [sounds];
    }

    if (flags.duration)           params['duration']           = flags.duration as number;
    if (flags.resolution)         params['resolution']         = flags.resolution as string;
    if (flags.seed !== undefined)  params['seed']              = flags.seed as number;
    if (flags.aspectRatio)         params['aspect_ratio']      = flags.aspectRatio as string;
    if (flags.movementAmplitude)   params['movement_amplitude'] = flags.movementAmplitude as string;
    if (flags.audio !== undefined) params['audio']             = flags.audio as boolean;
    if (flags.bgm !== undefined)   params['bgm']               = flags.bgm as boolean;

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});
