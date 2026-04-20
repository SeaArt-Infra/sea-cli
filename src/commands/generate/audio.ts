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

export const DEFAULT_AUDIO_MODEL = 'lyria_3_pro_preview';

export default defineCommand({
  name: 'generate audio',
  description: 'Generate audio / music via Lyria, Mureka, or other registered providers',
  usage: 'sac generate audio [--model <model>] [--prompt <text>] [flags]',
  options: [
    { flag: '--prompt <text>',             description: 'Audio / music description (required for prompt-driven models)', required: true },
    { flag: '--model <model>',             description: 'Model ID. Run with --list-models to see all options.' },
    { flag: '--list-models',               description: 'List all available audio models grouped by provider', type: 'boolean' },
    { flag: '--provider <name>',           description: 'Filter --list-models output by provider name' },
    // Mureka
    { flag: '--lyrics <text>',             description: 'Song lyrics (mureka_song_generator, required)' },
    { flag: '--mureka-model <model>',      description: 'Mureka model variant (auto/mureka-7.5/mureka-9 etc.)' },
    { flag: '--n <count>',                 description: 'Number of outputs (mureka)', type: 'number' },
    { flag: '--reference-id <id>',         description: 'Reference music ID (mureka)' },
    { flag: '--vocal-id <id>',             description: 'Vocal ID (mureka)' },
    { flag: '--melody-id <id>',            description: 'Melody ID (mureka)' },
    // Kling audio / video-to-audio
    { flag: '--video-url <url>',           description: 'Input video URL when supported' },
    { flag: '--video-id <id>',             description: 'Input video task or asset ID when supported' },
    { flag: '--sound-effect-prompt <text>', description: 'Sound effect prompt when supported' },
    { flag: '--bgm-prompt <text>',         description: 'Background music prompt when supported' },
    { flag: '--asmr-mode',                 description: 'Enable ASMR mode when supported', type: 'boolean' },
    { flag: '--external-task-id <id>',     description: 'External task ID when supported by the upstream provider' },
    // Output
    { flag: '--out-dir <dir>',             description: 'Download generated files to this directory' },
    { flag: '--out-prefix <prefix>',       description: 'Filename prefix for downloads (default: audio)' },
    { flag: '--async',                     description: 'Return task ID immediately without polling', type: 'boolean' },
  ],
  examples: [
    'sac generate audio --list-models',
    'sac generate audio --prompt "Upbeat electronic music"',
    'sac generate audio --prompt "Upbeat electronic music" --model lyria_3_pro_preview',
    'sac generate audio --prompt "Chill lo-fi beat" --model mureka_song_generator --lyrics "..."',
    'sac generate audio --prompt "Pop song" --model mureka_song_generator --lyrics "..." --mureka-model mureka-7.5',
    'sac generate audio --model kling_video_to_audio --video-url https://example.com/clip.mp4 --sound-effect-prompt "rain and city ambience"',
    'sac generate audio --prompt "Jazz" --model lyria_3_pro_preview --async',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const format = detectOutputFormat(config.output);

    // --list-models
    if (flags.listModels) {
      const byProvider = modelsByProvider('audio');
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

    const model = (flags.model as string | undefined) ?? DEFAULT_AUDIO_MODEL;

    const providerDef = getProvider(model);
    if (!providerDef) {
      throw new CLIError(
        `Unknown model "${model}". Run \`sac generate audio --list-models\` to see all options.`,
        ExitCode.USAGE,
      );
    }

    if (providerDef.category !== 'audio') {
      throw new CLIError(
        `Model "${model}" is a ${providerDef.category} model. Use \`sac generate ${providerDef.category}\` instead.`,
        ExitCode.USAGE,
      );
    }

    const requiresPrompt = providerDef.requiresPrompt ? providerDef.requiresPrompt(model) : true;

    let prompt = flags.prompt as string | undefined;
    if (!prompt && requiresPrompt) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const hint = await promptText({ message: 'Enter your audio prompt:' });
        if (!hint) { process.stderr.write('Cancelled.\n'); process.exit(1); }
        prompt = hint;
      } else {
        failIfMissing('prompt', 'sac generate audio [--model <model>] --prompt <text>');
      }
    }

    const body = providerDef.buildBody(model, prompt ?? '', flags);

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

      const prefix = (flags.outPrefix as string) || 'audio';
      const saved: string[] = [];

      for (let i = 0; i < urls.length; i++) {
        const ext = urls[i]!.includes('.wav') ? 'wav' : 'mp3';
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
