import { defineCommand } from '../../command';
import { CLIError } from '../../errors/base';
import { ExitCode } from '../../errors/codes';
import { request, requestJson } from '../../client/http';
import { chatEndpoint } from '../../client/endpoints';
import { parseSSE } from '../../client/stream';
import { formatOutput, detectOutputFormat } from '../../output/formatter';
import { isInteractive } from '../../utils/env';
import { promptText, failIfMissing } from '../../utils/prompt';
import { readFileSync } from 'fs';
import type { Config } from '../../config/schema';
import type { GlobalFlags } from '../../types/flags';

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface ChatResponse {
  id?: string;
  choices?: Array<{
    message?: { role: string; content: string };
    delta?: { content?: string };
    finish_reason?: string;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
}

export const DEFAULT_CHAT_MODEL = 'deepseek-v3-0324';

export default defineCommand({
  name: 'chat',
  description: 'Chat with an LLM via the SeaArt model gateway',
  usage: 'sac chat --message <text> [flags]',
  options: [
    { flag: '--model <model>',        description: 'Model ID (e.g. deepseek-v3-0324)', required: true },
    { flag: '--message <text>',       description: 'Message text (repeatable, prefix role: to set role)', type: 'array' },
    { flag: '--messages-file <path>', description: 'JSON file with messages array (- for stdin)' },
    { flag: '--system <text>',        description: 'System prompt' },
    { flag: '--max-tokens <n>',       description: 'Max tokens to generate', type: 'number' },
    { flag: '--temperature <n>',      description: 'Sampling temperature', type: 'number' },
    { flag: '--stream',               description: 'Stream response tokens', type: 'boolean' },
  ],
  examples: [
    'sac chat --model deepseek-v3-0324 --message "Hello"',
    'sac chat --model deepseek-v3-0324 --message "user:Hi" --message "assistant:Hello!" --message "How are you?"',
    'sac chat --model deepseek-v3-0324 --system "You are a helpful assistant." --message "Explain recursion"',
    'sac chat --model deepseek-v3-0324 --message "hi" --stream',
  ],
  async run(config: Config, flags: GlobalFlags) {
    const messages: ChatMessage[] = [];
    let system: string | undefined = flags.system as string | undefined;

    // Load from file
    if (flags.messagesFile) {
      const filePath = flags.messagesFile as string;
      const raw = filePath === '-'
        ? readFileSync(process.stdin.fd, 'utf-8')
        : readFileSync(filePath, 'utf-8');
      let parsed: Array<{ role: string; content: string }>;
      try {
        parsed = JSON.parse(raw) as Array<{ role: string; content: string }>;
      } catch {
        throw new CLIError(
          `Failed to parse messages file as JSON: ${filePath}`,
          ExitCode.USAGE,
          'File must be a JSON array of { role, content } objects.',
        );
      }
      for (const m of parsed) {
        if (!m.role || typeof m.content !== 'string') continue;
        if (m.role === 'system') system = m.content;
        else messages.push(m as ChatMessage);
      }
    }

    // Parse --message flags
    if (flags.message) {
      const validRoles = new Set(['system', 'user', 'assistant']);
      for (const m of flags.message as string[]) {
        const colonIdx = m.indexOf(':');
        const maybeRole = colonIdx !== -1 ? m.slice(0, colonIdx) : '';
        if (validRoles.has(maybeRole)) {
          const content = m.slice(colonIdx + 1);
          if (maybeRole === 'system') system = content;
          else messages.push({ role: maybeRole as 'user' | 'assistant', content });
        } else {
          messages.push({ role: 'user', content: m });
        }
      }
    }

    if (messages.length === 0) {
      if (isInteractive({ nonInteractive: config.nonInteractive })) {
        const hint = await promptText({ message: 'Enter your message:' });
        if (!hint) { process.stderr.write('Cancelled.\n'); process.exit(1); }
        messages.push({ role: 'user', content: hint });
      } else {
        failIfMissing('message', 'sac chat --model <model> --message <text>');
      }
    }

    const model = (flags.model as string) || config.defaultChatModel || DEFAULT_CHAT_MODEL;

    const shouldStream = flags.stream === true || (flags.stream === undefined && process.stdout.isTTY);
    const format = detectOutputFormat(config.output);

    const allMessages: ChatMessage[] = [];
    if (system) allMessages.push({ role: 'system', content: system });
    allMessages.push(...messages);

    const body: Record<string, unknown> = {
      model,
      messages: allMessages,
      stream: shouldStream,
    };
    if (flags.maxTokens) body.max_tokens = flags.maxTokens as number;
    if (flags.temperature !== undefined) body.temperature = flags.temperature as number;

    if (config.dryRun) {
      console.log(formatOutput({ request: body }, format));
      return;
    }

    const url = chatEndpoint(config);

    if (shouldStream) {
      const res = await request(config, { url, method: 'POST', body });

      let fullText = '';
      for await (const event of parseSSE(res)) {
        if (event.data === '[DONE]') break;
        try {
          const parsed = JSON.parse(event.data) as ChatResponse;
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            fullText += delta;
            process.stdout.write(delta);
          }
        } catch { /* skip unparseable */ }
      }
      process.stdout.write('\n');

      if (format === 'json') {
        console.log(formatOutput({ content: fullText }, format));
      }
    } else {
      const response = await requestJson<ChatResponse>(config, { url, method: 'POST', body });
      const text = response.choices?.[0]?.message?.content ?? '';

      if (config.quiet || format === 'text') {
        console.log(text);
      } else {
        console.log(formatOutput(response, format));
      }
    }
  },
});
