import { defineCommand } from '../../command';
import { readConfigFile, writeConfigFile } from '../../config/loader';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';

export default defineCommand({
  name: 'auth logout',
  description: 'Remove stored API key',
  usage: 'sac auth logout',
  examples: ['sac auth logout'],
  async run(config: Config, _flags: GlobalFlags) {
    if (config.dryRun) {
      process.stdout.write('Would remove API key from config.\n');
      return;
    }

    const existing = readConfigFile() as Record<string, unknown>;
    if (!existing.api_key) {
      process.stdout.write('No API key stored in config.\n');
      return;
    }

    delete existing.api_key;
    await writeConfigFile(existing);
    process.stdout.write('API key removed from config.\n');
  },
});
