import { CLIError } from '../../../errors/base';
import { ExitCode } from '../../../errors/codes';
import type { GlobalFlags } from '../../../types/flags';
import { registerProvider } from './store';

const VOLCES_3D_MODELS = [
  'volces_seed3d',
] as const;

function requireStringFlag(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new CLIError(message, ExitCode.USAGE);
  }
  return value;
}

function buildContent(prompt: string, imageUrl: string): Record<string, unknown>[] {
  return [
    {
      type: 'text',
      text: prompt,
    },
    {
      type: 'image_url',
      image_url: { url: imageUrl },
    },
  ];
}

registerProvider({
  provider: 'volces',
  category: '3d',
  models: VOLCES_3D_MODELS,
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown> {
    if (!prompt) {
      throw new CLIError(
        `Model "${model}" requires --prompt.`,
        ExitCode.USAGE,
      );
    }

    const imageUrl = requireStringFlag(
      flags.imageUrl,
      `Model "${model}" requires --image-url.`,
    );

    return {
      model,
      dash_scope: true,
      moderation: true,
      input: [
        {
          params: {
            content: buildContent(prompt, imageUrl),
          },
        },
      ],
      metadata: {},
    };
  },
});
