import { CLIError } from '../../../errors/base';
import { ExitCode } from '../../../errors/codes';
import type { GlobalFlags } from '../../../types/flags';
import { registerProvider } from './store';

// ── Model lists ──────────────────────────────────────────────────────────────

const T2V_MODELS = [
  'kling_v3',
] as const;

const I2V_MODELS = [
  'kling_v3_i2v',
] as const;

// ── Text-to-video ─────────────────────────────────────────────────────────────

registerProvider({
  provider: 'kling',
  category: 'video',
  models: T2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const params: Record<string, unknown> = { prompt };

    if (flags.duration)           params['duration']         = flags.duration as string;
    if (flags.aspectRatio)         params['aspect_ratio']    = flags.aspectRatio as string;
    if (flags.mode)               params['mode']             = flags.mode as string;
    if (flags.negativePrompt)     params['negative_prompt']  = flags.negativePrompt as string;
    if (flags.cfgScale !== undefined) params['cfg_scale']   = flags.cfgScale as number;
    if (flags.sound)              params['sound']            = flags.sound as string;
    if (flags.multiShot !== undefined) params['multi_shot'] = flags.multiShot as boolean;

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
  provider: 'kling',
  category: 'video',
  models: I2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const image = flags.imageUrl as string | undefined;
    const imageTail = flags.imageTailUrl as string | undefined;

    if (!image && !imageTail) {
      throw new CLIError(
        `Model "${model}" requires --image-url (first frame) or --image-tail-url (last frame).`,
        ExitCode.USAGE,
      );
    }

    const params: Record<string, unknown> = { prompt };
    if (image)      params['image']      = image;
    if (imageTail)  params['image_tail'] = imageTail;

    if (flags.duration)              params['duration']        = flags.duration as string;
    if (flags.aspectRatio)           params['aspect_ratio']    = flags.aspectRatio as string;
    if (flags.mode)                  params['mode']            = flags.mode as string;
    if (flags.negativePrompt)        params['negative_prompt'] = flags.negativePrompt as string;
    if (flags.cfgScale !== undefined) params['cfg_scale']      = flags.cfgScale as number;
    if (flags.sound)                 params['sound']           = flags.sound as string;
    if (flags.multiShot !== undefined) params['multi_shot']    = flags.multiShot as boolean;
    if (flags.shotType)              params['shot_type']       = flags.shotType as string;

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// suppress unused import warning
void CLIError;
void ExitCode;
