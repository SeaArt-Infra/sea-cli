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

// Importing registry triggers provider registration side-effects
import { getProvider, allModels, modelsByProvider } from './providers/registry';

interface GenerationCreateResponse {
  id: string;
  status: string;
  created_at?: number;
  error?: unknown;
}

export default defineCommand({
  name: 'generate image',
  description: 'Generate images via SeaArt, Volces, or other registered providers',
  usage: 'sac generate image --prompt <text> [flags]',
  options: [
    { flag: '--prompt <text>',          description: 'Image description (required)', required: true },
    { flag: '--model <model>',          description: 'Model ID. Run with --list-models to see all options.' },
    { flag: '--list-models',            description: 'List all available models grouped by provider', type: 'boolean' },
    { flag: '--provider <name>',        description: 'Filter --list-models output by provider name' },
    { flag: '--model-ver-no <ver>',     description: 'Model version number (SeaArt models only)' },
    { flag: '--n <count>',              description: 'Number of images (default: 1)', type: 'number' },
    { flag: '--width <px>',             description: 'Image width in pixels', type: 'number' },
    { flag: '--height <px>',            description: 'Image height in pixels', type: 'number' },
    { flag: '--size <size>',            description: 'Image size string, e.g. "2048x2048" or "2K" (Volces models)' },
    { flag: '--steps <n>',              description: 'Inference steps (SeaArt models)', type: 'number' },
    { flag: '--seed <n>',               description: 'Random seed', type: 'number' },
    { flag: '--cfg-scale <n>',          description: 'CFG / guidance scale (SeaArt models)', type: 'number' },
    { flag: '--denoise <n>',            description: 'Denoise strength [0,1] (z_image / z_image_turbo, default: 0.7)', type: 'number' },
    { flag: '--negative-prompt <text>', description: 'Negative prompt (SeaArt models)' },
    { flag: '--image-url <url>',        description: 'Input image URL (i2i / edit models)' },
    { flag: '--scale <n>',              description: 'Edit strength [0,1] (Volces edit models)', type: 'number' },
    { flag: '--action <n>',             description: 'Action type (SeaArt): 0=t2i 1=i2i 3=t2i+cn 5=i2i+cn', type: 'number' },
    { flag: '--out-dir <dir>',          description: 'Download generated images to this directory' },
    { flag: '--out-prefix <prefix>',    description: 'Filename prefix for downloads (default: image)' },
    { flag: '--async',                  description: 'Return task ID immediately without polling', type: 'boolean' },
  ],
  examples: [
    'sac generate image --list-models',
    'sac generate image --list-models --provider volces',
    'sac generate image --prompt "A cat in space"',
    'sac generate image --prompt "Portrait" --model sdxl --width 1024 --height 1024',
    'sac generate image --prompt "A cat in space" --model volces_seedream_5',
    'sac generate image --prompt "a cat" --model volces_jimeng_3_1 --width 1664 --height 936',
    'sac generate image --prompt "make it anime" --model volces_seededit_3_0 --image-url https://example.com/img.jpg',
    'sac generate image --prompt "Artwork" --model flux --async',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const format = detectOutputFormat(config.output);

    // --list-models
    if (flags.listModels) {
      const byProvider = modelsByProvider();
      const filterProvider = flags.provider as string | undefined;
      for (const [provider, models] of byProvider) {
        if (filterProvider && provider !== filterProvider) continue;
        if (format === 'json') {
          console.log(formatOutput({ provider, models }, format));
        } else {
          process.stdout.write(`\n[${provider}]\n`);
          for (const m of models) process.stdout.write(`  ${m}\n`);
        }
      }
      return;
    }

    let prompt = flags.prompt as string | undefined;
    if (!prompt) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const hint = await promptText({ message: 'Enter your image prompt:' });
        if (!hint) { process.stderr.write('Cancelled.\n'); process.exit(1); }
        prompt = hint;
      } else {
        failIfMissing('prompt', 'sac generate image --prompt <text>');
      }
    }

    const DEFAULT_MODEL = 'sdxl';
    const model = (flags.model as string) || config.defaultImageModel || DEFAULT_MODEL;

    const providerDef = getProvider(model);
    if (!providerDef) {
      throw new CLIError(
        `Unknown model "${model}". Run \`sac generate image --list-models\` to see all options.`,
        ExitCode.USAGE,
      );
    }

    const body = providerDef.buildBody(model, prompt!, flags);

    if (config.dryRun) {
      console.log(formatOutput({ request: body }, format));
      return;
    }

    const url = generationEndpoint(config);

    if (!config.quiet) {
      process.stderr.write(`[${providerDef.provider}/${model}]\n`);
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

    if (flags.async || config.async) {
      console.log(formatOutput({ task_id: taskId, status: createResp.status }, format));
      return;
    }

    const result = await pollTask(config, { taskId });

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

    if (flags.outDir) {
      const outDir = flags.outDir as string;
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

      const prefix = (flags.outPrefix as string) || 'image';
      const saved: string[] = [];

      for (let i = 0; i < urls.length; i++) {
        const ext = urls[i]!.includes('.png') ? 'png' : 'webp';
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

// Re-export for tests and other commands that need the model list
export { allModels, modelsByProvider, getProvider };
