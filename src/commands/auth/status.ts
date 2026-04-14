import { defineCommand } from '../../command';
import { readConfigFile, writeConfigFile } from '../../config/loader';
import { maskToken } from '../../utils/token';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';

export default defineCommand({
  name: 'auth status',
  description: 'Show current authentication state',
  usage: 'sac auth status',
  examples: [
    'sac auth status',
    'sac auth status --output json',
  ],
  async run(config: Config, _flags: GlobalFlags) {
    const file = readConfigFile();
    const token = config.apiKey || config.fileApiKey;

    if (!token) {
      process.stdout.write('Not authenticated.\n');
      process.stderr.write('  Run: sac auth login --api-key <token>\n');
      process.stderr.write('  Or set: export SAC_API_KEY=<token>\n');
      return;
    }

    const source = config.apiKey
      ? '--api-key flag'
      : process.env.SAC_API_KEY
        ? 'SAC_API_KEY env var'
        : 'config file';

    process.stdout.write(`Authenticated\n`);
    process.stdout.write(`  Key:    ${maskToken(token)}\n`);
    process.stdout.write(`  Source: ${source}\n`);
    if (file.api_key) {
      process.stdout.write(`  Config: ${config.configPath}\n`);
    }
  },
});
