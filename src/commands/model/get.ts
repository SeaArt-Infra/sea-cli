import { defineCommand } from '../../command';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';

const SKILLS_BASE = 'http://127.0.0.1:8765';

export default defineCommand({
  name: 'model get',
  description: 'Get the SKILL.md for a model from the local skill server',
  usage: 'sac model get <model>',
  options: [],
  examples: [
    'sac model get kling_v3',
    'sac model get alibaba_wan27_i2v',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const model = (flags._positional as string[] | undefined)?.[0];
    if (!model) {
      throw new CLIError('Model name is required.', ExitCode.USAGE, 'sac model get <model>');
    }

    let res: Response;
    try {
      res = await fetch(`${SKILLS_BASE}/query?model=${encodeURIComponent(model)}`);
    } catch {
      throw new CLIError(
        'Cannot reach local skill server at http://127.0.0.1:8765.',
        ExitCode.NETWORK,
        'Start it with: python3 model_skills_server.py',
      );
    }

    if (res.status === 404) {
      throw new CLIError(`Model "${model}" not found.`, ExitCode.GENERAL, 'Run: sac model search to list available models');
    }
    if (!res.ok) {
      throw new CLIError(`Skill server error: HTTP ${res.status}`, ExitCode.GENERAL);
    }

    const text = await res.text();
    process.stdout.write(text);
  },
});
