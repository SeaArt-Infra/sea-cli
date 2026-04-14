import { defineCommand } from '../../command';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { requestJson } from '../../client/http';
import { generationEndpoint } from '../../client/endpoints';
import { pollTask } from '../../polling/poll';
import { downloadFile } from '../../files/download';
import { formatOutput, detectOutputFormat } from '../../output/formatter';
import { isInteractive } from '../../utils/env';
import { promptText, failIfMissing } from '../../utils/prompt';
import { mkdirSync, existsSync } from 'fs';
import { join } from 'path';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';

// Supported SeaArt image models
export const IMAGE_MODELS = [
  'flux',
  'flux2',
  'flux2_klein',
  'sdxl',
  'sd3.5',
  'sd15',
  'z_image',
  'z_image_turbo',
  'anima',
  'chroma',
  'kontext',
] as const;

export type ImageModel = typeof IMAGE_MODELS[number];

const DEFAULT_IMAGE_MODEL: ImageModel = 'sdxl';

/** Default model_ver_no for each model. Can be overridden with --model-ver-no. */
export const DEFAULT_MODEL_VER: Partial<Record<ImageModel, string>> = {
  sdxl: 'c9090ffbe5649de2f34cfe5b865d50fe',
};

interface GenerationCreateResponse {
  id: string;
  status: string;
  created_at?: number;
  error?: unknown;
}

export default defineCommand({
  name: 'generate image',
  description: 'Generate images using SeaArt models (flux, sdxl, sd3.5, etc.)',
  usage: 'sac generate image --prompt <text> [flags]',
  options: [
    { flag: '--prompt <text>',        description: 'Image description (required)', required: true },
    { flag: '--model <model>',        description: `Model to use (default: ${DEFAULT_IMAGE_MODEL}). Options: ${IMAGE_MODELS.join(', ')}` },
    { flag: '--model-ver-no <ver>',   description: 'Model version number (optional)' },
    { flag: '--n <count>',            description: 'Number of images to generate (default: 1)', type: 'number' },
    { flag: '--width <px>',           description: 'Image width in pixels', type: 'number' },
    { flag: '--height <px>',          description: 'Image height in pixels', type: 'number' },
    { flag: '--steps <n>',            description: 'Inference steps (default: 20)', type: 'number' },
    { flag: '--seed <n>',             description: 'Random seed', type: 'number' },
    { flag: '--cfg-scale <n>',        description: 'CFG scale / guidance scale', type: 'number' },
    { flag: '--negative-prompt <text>', description: 'Negative prompt' },
    { flag: '--image-url <url>',      description: 'Input image URL (for image-to-image)' },
    { flag: '--action <n>',           description: 'Action type: 0=t2i, 1=i2i, 3=t2i+controlnet, 5=i2i+controlnet', type: 'number' },
    { flag: '--out-dir <dir>',        description: 'Directory to download generated images' },
    { flag: '--out-prefix <prefix>',  description: 'Filename prefix (default: image)' },
    { flag: '--async',                description: 'Return task ID immediately without waiting', type: 'boolean' },
  ],
  examples: [
    'sac generate image --prompt "A cat in space"',
    'sac generate image --prompt "Portrait photo" --model sdxl --width 1024 --height 1024',
    'sac generate image --prompt "Anime girl" --model anima --n 2 --out-dir ./output',
    'sac generate image --prompt "Futuristic city" --model flux --steps 30 --seed 42',
    'sac generate image --prompt "Edit this" --image-url https://example.com/img.jpg --action 1',
    'sac generate image --prompt "Artwork" --model flux --async',
  ],
  async run(config: Config, flags: GlobalFlags) {
    let prompt = flags.prompt as string | undefined;

    if (!prompt) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const hint = await promptText({ message: 'Enter your image prompt:' });
        if (!hint) {
          process.stderr.write('Cancelled.\n');
          process.exit(1);
        }
        prompt = hint;
      } else {
        failIfMissing('prompt', 'sac generate image --prompt <text>');
      }
    }

    const model = (flags.model as string) || config.defaultImageModel || DEFAULT_IMAGE_MODEL;

    // Validate model
    if (!IMAGE_MODELS.includes(model as ImageModel)) {
      throw new CLIError(
        `Unknown model "${model}". Valid options: ${IMAGE_MODELS.join(', ')}`,
        ExitCode.USAGE,
      );
    }

    const action = (flags.action as number | undefined) ?? ((flags.imageUrl) ? 1 : 0);

    const params: Record<string, unknown> = {
      prompt,
      n_iter: (flags.n as number | undefined) ?? 1,
      action,
    };

    // Use --model-ver-no flag, or fall back to built-in default for the model
    const modelVerNo = (flags.modelVerNo as string | undefined) || DEFAULT_MODEL_VER[model as ImageModel];
    if (modelVerNo) params.model_ver_no = modelVerNo;
    if (flags.width) params.width = flags.width as number;
    if (flags.height) params.height = flags.height as number;
    if (flags.steps) params.steps = flags.steps as number;
    if (flags.seed !== undefined) params.seed = flags.seed as number;
    if (flags.cfgScale !== undefined) params.cfg_scale = flags.cfgScale as number;
    if (flags.negativePrompt) params.negative_prompt = flags.negativePrompt as string;

    const inputItem: Record<string, unknown> = { params };

    if (flags.imageUrl) {
      inputItem.content = [{ type: 'image', url: flags.imageUrl as string }];
    }

    const body = {
      model,
      dash_scope: true,
      moderation: true,
      input: [inputItem],
      metadata: {},
    };

    const format = detectOutputFormat(config.output);

    if (config.dryRun) {
      console.log(formatOutput({ request: body }, format));
      return;
    }

    const url = generationEndpoint(config);

    if (!config.quiet) {
      process.stderr.write(`[Model: ${model}]\n`);
    }

    const createResp = await requestJson<GenerationCreateResponse>(config, {
      url,
      method: 'POST',
      body,
    });

    const taskId = createResp.id;

    if (!taskId) {
      throw new CLIError('No task ID returned from API.', ExitCode.GENERAL);
    }

    // Async mode: just print task ID
    if (flags.async || config.async) {
      console.log(formatOutput({ task_id: taskId, status: createResp.status }, format));
      return;
    }

    // Poll for completion
    const result = await pollTask(config, { taskId });

    // Collect output URLs
    const urls: string[] = [];
    for (const out of result.output ?? []) {
      for (const c of out.content ?? []) {
        if (c.url) urls.push(c.url);
      }
    }

    if (urls.length === 0) {
      console.log(formatOutput(result, format));
      return;
    }

    // Download if --out-dir specified, otherwise just print URLs
    if (flags.outDir) {
      const outDir = flags.outDir as string;
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

      const prefix = (flags.outPrefix as string) || 'image';
      const saved: string[] = [];

      for (let i = 0; i < urls.length; i++) {
        const ext = urls[i]!.includes('.png') ? 'png' : 'jpg';
        const filename = `${prefix}_${String(i + 1).padStart(3, '0')}.${ext}`;
        const destPath = join(outDir, filename);
        await downloadFile(urls[i]!, destPath, { quiet: config.quiet });
        saved.push(destPath);
      }

      console.log(formatOutput({ task_id: taskId, saved }, format));
    } else {
      if (config.quiet) {
        console.log(urls.join('\n'));
      } else {
        console.log(formatOutput({ task_id: taskId, urls }, format));
      }
    }
  },
});
