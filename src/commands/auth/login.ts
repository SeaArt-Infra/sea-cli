import { defineCommand } from '../../command';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { readConfigFile, writeConfigFile } from '../../config/loader';
import { getConfigPath } from '../../config/paths';
import { isInteractive } from '../../utils/env';
import { promptText, promptConfirm } from '../../utils/prompt';
import { maskToken } from '../../utils/token';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';
import { probeApiKey } from '../../auth/probe';

export default defineCommand({
  name: 'auth login',
  description: 'Save your API key for authentication',
  usage: 'sac auth login --api-key <token>',
  options: [
    { flag: '--api-key <key>', description: 'Bearer token to store' },
  ],
  examples: [
    'sac auth login --api-key sa-xxxxx',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const envKey = process.env.SAC_API_KEY;

    let key = flags.apiKey as string | undefined;

    if (!key && envKey) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const proceed = await promptConfirm({
          message: `Detected SAC_API_KEY in environment (${maskToken(envKey)}).\nDo you want to save it to the config file?`,
        });
        if (proceed) key = envKey;
        else {
          process.stdout.write('Login skipped. Using environment variable.\n');
          return;
        }
      } else {
        key = envKey;
      }
    }

    if (!key) {
      if (!isInteractive({ nonInteractive: config.nonInteractive })) {
        throw new CLIError(
          '--api-key is required.',
          ExitCode.USAGE,
          'sac auth login --api-key sa-xxxxx',
        );
      }
      const input = await promptText({ message: 'Enter your SeaArt API key:' });
      if (!input) throw new CLIError('API key is required.', ExitCode.AUTH);
      key = input;
    }

    if (config.dryRun) {
      process.stdout.write(`Would validate and save API key: ${maskToken(key)}\n`);
      return;
    }

    process.stderr.write('Validating API key... ');
    const probe = await probeApiKey({
      ...config,
      apiKey: key,
      fileApiKey: undefined,
    });

    if (probe.status === 'invalid') {
      process.stderr.write('Invalid\n');
      throw new CLIError(
        'API key validation failed.',
        ExitCode.AUTH,
        `${probe.message}\nRe-authenticate: sac auth login --api-key <token>`,
      );
    }

    if (probe.status === 'unknown') {
      process.stderr.write('Failed\n');
      throw new CLIError(
        'Could not validate API key.',
        ExitCode.NETWORK,
        `${probe.message}\nCheck your network and retry.`,
      );
    }

    process.stderr.write('Valid\n');

    const existing = readConfigFile() as Record<string, unknown>;
    existing.api_key = key;
    await writeConfigFile(existing);

    process.stderr.write(`API key saved to ${getConfigPath()}\n`);
    process.stdout.write(`Logged in. Key: ${maskToken(key)}\n`);
  },
});
