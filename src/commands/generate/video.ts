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
import { buildProviderModelsList } from './model-list';

// Importing registry triggers provider registration side-effects
import { getProvider, modelsByProvider } from './providers/registry';

interface GenerationCreateResponse {
  id: string;
  status: string;
  created_at?: number;
  error?: unknown;
}

export default defineCommand({
  name: 'generate video',
  description: 'Generate videos via Vidu, Kling, Alibaba, or other registered providers',
  usage: 'sac generate video --prompt <text> --model <model> [flags]',
  options: [
    { flag: '--prompt <text>',             description: 'Video description (required)', required: true },
    { flag: '--model <model>',             description: 'Model ID. Run with --list-models to see all options.', required: true },
    { flag: '--list-models',               description: 'List all available video models grouped by provider', type: 'boolean' },
    { flag: '--provider <name>',           description: 'Filter --list-models output by provider name' },
    // Common video
    { flag: '--duration <n>',              description: 'Video duration in seconds', type: 'number' },
    { flag: '--aspect-ratio <ratio>',      description: 'Aspect ratio, e.g. "16:9", "9:16", "1:1"' },
    { flag: '--resolution <res>',          description: 'Resolution preset, e.g. "720p", "1080p", "1K", "2K"' },
    { flag: '--seed <n>',                  description: 'Random seed', type: 'number' },
    { flag: '--size <size>',               description: 'Size string (Alibaba t2v), e.g. "1280x720"' },
    // Input images
    { flag: '--image-url <url>',           description: 'First-frame image URL (i2v)' },
    { flag: '--image-tail-url <url>',      description: 'Last-frame image URL (kling i2v)' },
    { flag: '--image-urls <url>',          description: 'Multiple input image URLs (repeat flag)', type: 'array' },
    { flag: '--reference-urls <url>',      description: 'Reference file URLs (repeat flag, Alibaba reference)', type: 'array' },
    // Motion / quality
    { flag: '--movement-amplitude <val>',  description: 'Motion amount: auto/small/medium/large (Vidu)' },
    { flag: '--mode <mode>',               description: 'Generation mode, e.g. "pro", "std" (Kling)' },
    { flag: '--shot-type <type>',          description: 'Shot type, e.g. "single"/"multi" (Alibaba t2v); "customize" when --multi-shot (Kling)' },
    { flag: '--multi-shot',                description: 'Enable multi-scene video (Kling t2v and i2v)', type: 'boolean' },
    { flag: '--negative-prompt <text>',    description: 'Negative prompt (Kling)' },
    { flag: '--cfg-scale <n>',             description: 'CFG / guidance scale (Kling)', type: 'number' },
    // Audio
    { flag: '--audio',                     description: 'Enable audio output', type: 'boolean' },
    { flag: '--bgm',                       description: 'Add background music (Vidu)', type: 'boolean' },
    { flag: '--sound <on|off>',            description: 'Audio switch (Kling)' },
    { flag: '--audio-url <url>',           description: 'Background audio URL (Alibaba t2v)' },
    { flag: '--sounds <url>',              description: 'Reference audio URLs (repeat flag, Vidu reference)', type: 'array' },
    // Output
    { flag: '--out-dir <dir>',             description: 'Download generated files to this directory' },
    { flag: '--out-prefix <prefix>',       description: 'Filename prefix for downloads (default: video)' },
    { flag: '--async',                     description: 'Return task ID immediately without polling', type: 'boolean' },
  ],
  examples: [
    'sac generate video --list-models',
    'sac generate video --list-models --provider vidu',
    'sac generate video --prompt "A sunset timelapse" --model vidu_q3_pro',
    'sac generate video --prompt "Animate this photo" --model vidu_q3_pro_i2v --image-url https://example.com/photo.jpg',
    'sac generate video --prompt "Ocean waves" --model kling_v3 --duration 5 --aspect-ratio 16:9',
    'sac generate video --prompt "Make it move" --model kling_v3_i2v --image-url https://example.com/photo.jpg',
    'sac generate video --prompt "Mountain scene" --model alibaba_wanx26_t2v --async',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const format = detectOutputFormat(config.output);

    // --list-models
    if (flags.listModels) {
      const byProvider = modelsByProvider('video');
      const filterProvider = flags.provider as string | undefined;
      const providers = buildProviderModelsList(byProvider, filterProvider);
      if (format === 'json') {
        console.log(formatOutput({ providers }, format));
      } else {
        for (const { provider, models } of providers) {
          process.stdout.write(`\n[${provider}]\n`);
          for (const m of models) process.stdout.write(`  ${m}\n`);
        }
      }
      return;
    }

    let prompt = flags.prompt as string | undefined;
    if (!prompt) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const hint = await promptText({ message: 'Enter your video prompt:' });
        if (!hint) { process.stderr.write('Cancelled.\n'); process.exit(1); }
        prompt = hint;
      } else {
        failIfMissing('prompt', 'sac generate video --prompt <text> --model <model>');
      }
    }

    const model = flags.model as string | undefined;
    if (!model) {
      failIfMissing('model', 'sac generate video --model <model> --prompt <text>');
    }

    const providerDef = getProvider(model!);
    if (!providerDef) {
      throw new CLIError(
        `Unknown model "${model!}". Run \`sac generate video --list-models\` to see all options.`,
        ExitCode.USAGE,
      );
    }

    if (providerDef.category !== 'video') {
      throw new CLIError(
        `Model "${model!}" is a ${providerDef.category} model. Use \`sac generate ${providerDef.category}\` instead.`,
        ExitCode.USAGE,
      );
    }

    const body = providerDef.buildBody(model!, prompt!, flags);

    if (config.dryRun) {
      console.log(formatOutput({ request: body }, format));
      return;
    }

    const url = generationEndpoint(config);

    if (!config.quiet) {
      process.stderr.write(`[${providerDef.provider}/${model!}]\n`);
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

      const prefix = (flags.outPrefix as string) || 'video';
      const saved: string[] = [];

      for (let i = 0; i < urls.length; i++) {
        const ext = urls[i]!.includes('.mp4') ? 'mp4' : 'mp4';
        const filename = `${prefix}_${String(i + 1).padStart(3, '0')}.${ext}`;
        const destPath = join(outDir, filename);
        await downloadFile(urls[i]!, destPath, { quiet: config.quiet });
        saved.push(destPath);
      }

      console.log(formatOutput({ task_id: taskId, saved }, format));
    } else if (config.quiet && format === 'text') {
      console.log(urls.join('\n'));
    } else {
      console.log(formatOutput({ task_id: taskId, urls }, format));
    }
  },
});
