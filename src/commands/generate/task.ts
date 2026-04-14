import { defineCommand } from '../../command';
import { requestJson } from '../../client/http';
import { taskEndpoint } from '../../client/endpoints';
import { formatOutput, detectOutputFormat } from '../../output/formatter';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';
import type { TaskResponse } from '../../polling/poll';

export default defineCommand({
  name: 'generate task',
  description: 'Query the status of a generation task',
  usage: 'sac generate task <task-id>',
  options: [],
  examples: [
    'sac generate task abc123',
    'sac generate task abc123 --output json',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const taskId = (flags._positional as string[] | undefined)?.[0] || (flags.taskId as string | undefined);

    if (!taskId) {
      throw new CLIError('Task ID is required.', ExitCode.USAGE, 'sac generate task <task-id>');
    }

    const format = detectOutputFormat(config.output);
    const data = await requestJson<TaskResponse>(config, {
      url: taskEndpoint(config, taskId),
      method: 'GET',
    });

    console.log(formatOutput(data, format));
  },
});
