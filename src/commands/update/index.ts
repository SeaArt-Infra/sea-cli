import { defineCommand } from '../../command';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { selfUpdate } from '../../updater';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';
import { detectOutputFormat } from '../../output/formatter';

const CLI_VERSION = process.env.CLI_VERSION ?? '0.1.0';

export default defineCommand({
  name: 'update',
  description: 'Update sac to the latest version',
  usage: 'sac update',
  options: [
    { flag: '--force', description: 'Re-install even if already up to date', type: 'boolean' },
  ],
  examples: [
    'sac update',
    'sac update --force',
    'sac update --quiet',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const format = detectOutputFormat(config.output);
    if (format === 'json') {
      throw new CLIError(
        'The update command does not support --output json.',
        ExitCode.USAGE,
        'Use --output text for update progress and results.',
      );
    }

    try {
      await selfUpdate(CLI_VERSION, {
        quiet: config.quiet,
        force: flags.force as boolean || false,
      });
    } catch (err) {
      throw new CLIError(
        (err as Error).message,
        ExitCode.NETWORK,
      );
    }
  },
});
