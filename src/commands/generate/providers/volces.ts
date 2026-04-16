import { CLIError } from '../../../errors/base';
import { ExitCode } from '../../../errors/codes';
import type { GlobalFlags } from '../../../types/flags';
import { registerProvider } from './store';

// ── Model lists ──────────────────────────────────────────────────────────────

/** Text-to-image Volces models */
const T2I_MODELS = [
  'volces_seedream_5',
  'volces_seedream_4_5',
  'volces_jimeng_3_1',
  'volces_jimeng_3_0',
] as const;

/** Image editing Volces models */
const I2I_MODELS = [
  'volces_seededit_3_0',
  'volces_seededit_3_0_i2i',
  'volces_jimeng_i2i_3_0',
] as const;

export const VOLCES_MODELS = [...T2I_MODELS, ...I2I_MODELS] as const;

const I2I_SET = new Set<string>(I2I_MODELS);

// ── Body builders ────────────────────────────────────────────────────────────

function buildT2IParams(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
  const params: Record<string, unknown> = { prompt };

  if (flags.seed !== undefined) params.seed = flags.seed as number;

  if (model.includes('seedream')) {
    // seedream uses a `size` string (e.g. "2048x2048", "2K") or WxH from flags
    if (flags.size) {
      params.size = flags.size as string;
    } else if (flags.width && flags.height) {
      params.size = `${flags.width as number}x${flags.height as number}`;
    }
    // optional reference image
    if (flags.imageUrl) params.image = flags.imageUrl as string;
  }

  if (model.includes('jimeng')) {
    // jimeng uses separate width/height integers
    if (flags.width)  params.width  = flags.width  as number;
    if (flags.height) params.height = flags.height as number;
  }

  return params;
}

function buildI2IParams(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
  const imageUrl = flags.imageUrl as string | undefined;
  if (!imageUrl) {
    throw new CLIError(
      `Model "${model}" requires --image-url (image editing model).`,
      ExitCode.USAGE,
    );
  }

  const params: Record<string, unknown> = { prompt };

  if (model === 'volces_seededit_3_0_i2i') {
    // single `image` string field
    params.image = imageUrl;
    if (flags.size) params.size = flags.size as string;
  } else {
    // seededit_3_0 and jimeng_i2i_3_0 use image_urls array
    params.image_urls = [imageUrl];
    if (flags.width)  params.width  = flags.width  as number;
    if (flags.height) params.height = flags.height as number;
  }

  if (flags.scale !== undefined)  params.scale = flags.scale as number;
  if (flags.seed  !== undefined)  params.seed  = flags.seed  as number;

  return params;
}

// ── Registration ─────────────────────────────────────────────────────────────

registerProvider({
  provider: 'volces',
  category: 'image',
  models: VOLCES_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const params = I2I_SET.has(model)
      ? buildI2IParams(model, prompt, flags)
      : buildT2IParams(model, prompt, flags);

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});
