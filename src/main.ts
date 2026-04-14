import { scanCommandPath, parseFlags } from './args';
import { registry } from './registry';
import { GLOBAL_OPTIONS } from './command';
import { handleError } from './errors/handler';
import { loadConfig, readConfigFile } from './config/loader';
import { checkForUpdate } from './updater';

const CLI_VERSION = process.env.CLI_VERSION ?? '0.1.0';

// Handle Ctrl+C gracefully
process.on('SIGINT', () => {
  process.stderr.write('\nInterrupted. Exiting.\n');
  process.exit(130);
});

// Handle stdout EPIPE gracefully
process.stdout.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code === 'EPIPE') process.exit(0);
  else throw e;
});

// Commands that don't require auth setup
const NO_AUTH_SETUP = [
  ['auth', 'login'],
  ['auth', 'logout'],
  ['auth', 'status'],
  ['config', 'show'],
  ['config', 'set'],
  ['update'],
];

async function main() {
  const argv = process.argv.slice(2);

  if (argv.includes('--version') || argv.includes('-v')) {
    console.log(`sac ${CLI_VERSION}`);
    await checkForUpdate(CLI_VERSION);
    process.exit(0);
  }

  const commandPath = scanCommandPath(argv, GLOBAL_OPTIONS);

  if (argv.includes('--help') || argv.includes('-h')) {
    registry.printHelp(commandPath, process.stderr);
    process.exit(0);
  }

  // No command: show help
  if (commandPath.length === 0) {
    registry.printHelp([], process.stderr);
    process.exit(0);
  }

  const { command, extra } = registry.resolve(commandPath);
  const flags = parseFlags(argv, [...GLOBAL_OPTIONS, ...(command.options ?? [])]);

  if (extra.length > 0) (flags as Record<string, unknown>)._positional = extra;

  const config = loadConfig(flags);

  // Check auth for commands that need it
  const needsAuthSetup = !NO_AUTH_SETUP.some(
    (cmd) => cmd.every((c, i) => commandPath[i] === c),
  );

  if (needsAuthSetup && !config.dryRun) {
    const token = config.apiKey || config.fileApiKey || process.env.SAC_API_KEY;
    if (!token) {
      const { CLIError } = await import('./errors/base');
      const { ExitCode } = await import('./errors/codes');
      throw new CLIError(
        'No API key found.',
        ExitCode.AUTH,
        'Set env var:    export SAC_API_KEY=<token>\nPass directly:  --api-key <token>\nOr login:       sac auth login --api-key <token>',
      );
    }
    // Populate from env if needed
    if (!config.apiKey && !config.fileApiKey && process.env.SAC_API_KEY) {
      config.fileApiKey = process.env.SAC_API_KEY;
    }
  }

  await command.execute(config, flags);
}

main().catch(handleError);
