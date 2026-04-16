import { CLIError } from '../../../errors/base';
import { ExitCode } from '../../../errors/codes';
import type { GlobalFlags } from '../../../types/flags';
import { registerProvider } from './store';

// ── Model lists ──────────────────────────────────────────────────────────────

const IMAGE_MODELS = [
  'alibaba_wan27_image_pro',
] as const;

const VIDEO_T2V_MODELS = [
  'alibaba_wanx26_t2v',
] as const;

const VIDEO_I2V_MODELS = [
  'alibaba_wanx26_i2v',
] as const;

const VIDEO_REF_MODELS = [
  'alibaba_wanx26_reference',
] as const;

// 网关规则（来自网关源码）：
//   body = { id, model, input: [data], ...extra_params }
//   data = request["data"] = { params: { <上游原始 body 字段> } }
//
// alibaba 上游原始 body = { input: {...}, parameters: {...} }
// 所以 data.params = { input: {...}, parameters: {...} }
// 即 input[0].params.input  → 上游 input
//    input[0].params.parameters → 上游 parameters

// ── Image generation (wan27_image_pro) ───────────────────────────────────────

registerProvider({
  provider: 'alibaba',
  category: 'image',
  models: IMAGE_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const content: Record<string, string>[] = [];
    if (flags.imageUrl) content.push({ image: flags.imageUrl as string });
    content.push({ text: prompt });

    const upstreamInput: Record<string, unknown> = {
      messages: [{ role: 'user', content }],
    };

    const upstreamParameters: Record<string, unknown> = {};
    if (flags.size)               upstreamParameters['size'] = flags.size as string;
    if (flags.n)                  upstreamParameters['n']    = flags.n as number;
    if (flags.seed !== undefined)  upstreamParameters['seed'] = flags.seed as number;

    const params: Record<string, unknown> = { input: upstreamInput };
    if (Object.keys(upstreamParameters).length > 0) params['parameters'] = upstreamParameters;

    return {
      model,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// ── Text-to-video (wanx26_t2v) ───────────────────────────────────────────────

registerProvider({
  provider: 'alibaba',
  category: 'video',
  models: VIDEO_T2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const upstreamInput: Record<string, unknown> = { prompt };
    if (flags.audioUrl) upstreamInput['audio_url'] = flags.audioUrl as string;

    const upstreamParameters: Record<string, unknown> = {};
    if (flags.duration !== undefined) upstreamParameters['duration']        = flags.duration as number;
    if (flags.size)                   upstreamParameters['size']            = flags.size as string;
    if (flags.shotType)               upstreamParameters['shot_type']       = flags.shotType as string;
    if (flags.seed !== undefined)     upstreamParameters['seed']            = flags.seed as number;
    if (flags.audio !== undefined)    upstreamParameters['audio']           = flags.audio as boolean;
    if (flags.negativePrompt)         upstreamParameters['negative_prompt'] = flags.negativePrompt as string;

    const params: Record<string, unknown> = { input: upstreamInput };
    if (Object.keys(upstreamParameters).length > 0) params['parameters'] = upstreamParameters;

    return {
      model,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// ── Image-to-video (wanx26_i2v) ──────────────────────────────────────────────

registerProvider({
  provider: 'alibaba',
  category: 'video',
  models: VIDEO_I2V_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const imageUrl = flags.imageUrl as string | undefined;
    if (!imageUrl) {
      throw new CLIError(`Model "${model}" requires --image-url (first-frame image).`, ExitCode.USAGE);
    }

    const upstreamInput: Record<string, unknown> = { img_url: imageUrl };
    if (prompt)         upstreamInput['prompt']    = prompt;
    if (flags.audioUrl) upstreamInput['audio_url'] = flags.audioUrl as string;

    const upstreamParameters: Record<string, unknown> = {};
    if (flags.resolution)             upstreamParameters['resolution']       = flags.resolution as string;
    if (flags.duration !== undefined) upstreamParameters['duration']         = flags.duration as number;
    if (flags.seed !== undefined)     upstreamParameters['seed']             = flags.seed as number;
    if (flags.audio !== undefined)    upstreamParameters['audio']            = flags.audio as boolean;
    if (flags.negativePrompt)         upstreamParameters['negative_prompt']  = flags.negativePrompt as string;
    if (flags.shotType)               upstreamParameters['shot_type']        = flags.shotType as string;

    const params: Record<string, unknown> = { input: upstreamInput };
    if (Object.keys(upstreamParameters).length > 0) params['parameters'] = upstreamParameters;

    return {
      model,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});

// ── Reference-to-video (wanx26_reference) ────────────────────────────────────

registerProvider({
  provider: 'alibaba',
  category: 'video',
  models: VIDEO_REF_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    const upstreamInput: Record<string, unknown> = { prompt };

    const refUrls = flags.referenceUrls as string[] | string | undefined;
    if (refUrls) {
      upstreamInput['reference_urls'] = Array.isArray(refUrls) ? refUrls : [refUrls];
    }
    if (flags.audioUrl) upstreamInput['audio_url'] = flags.audioUrl as string;

    const upstreamParameters: Record<string, unknown> = {};
    if (flags.duration !== undefined) upstreamParameters['duration']        = flags.duration as number;
    if (flags.size)                   upstreamParameters['size']            = flags.size as string;
    if (flags.seed !== undefined)     upstreamParameters['seed']            = flags.seed as number;
    if (flags.audio !== undefined)    upstreamParameters['audio']           = flags.audio as boolean;
    if (flags.shotType)               upstreamParameters['shot_type']       = flags.shotType as string;
    if (flags.negativePrompt)         upstreamParameters['negative_prompt'] = flags.negativePrompt as string;

    const params: Record<string, unknown> = { input: upstreamInput };
    if (Object.keys(upstreamParameters).length > 0) params['parameters'] = upstreamParameters;

    return {
      model,
      moderation: true,
      input: [{ params }],
      metadata: {},
    };
  },
});
