import type { Config } from '../config/schema';
import type { ApiErrorBody } from '../errors/api';
import { CLIError } from '../errors/base';
import { ExitCode } from '../errors/codes';
import { mapApiError } from '../errors/api';

export interface RequestOpts {
  url: string;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeout?: number;
  noAuth?: boolean;
}

export async function request(config: Config, opts: RequestOpts): Promise<Response> {
  const version = process.env.CLI_VERSION ?? '0.1.0';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': `sac-cli/${version}`,
    ...opts.headers,
  };

  if (!opts.noAuth) {
    const token = config.apiKey || config.fileApiKey;
    if (!token) {
      throw new CLIError(
        'No API key found.',
        ExitCode.AUTH,
        'Set env var:    export SAC_API_KEY=<token>\nPass directly:  --api-key <token>\nOr login:       sac auth login --api-key <token>',
      );
    }
    headers['Authorization'] = `Bearer ${token}`;

    if (config.verbose) {
      process.stderr.write(`> ${opts.method ?? 'GET'} ${opts.url}\n`);
      process.stderr.write(`> Auth: ${token.slice(0, 8)}...\n`);
    }
  }

  const timeoutMs = (opts.timeout ?? config.timeout) * 1000;

  const res = await fetch(opts.url, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (config.verbose) {
    process.stderr.write(`< ${res.status} ${res.statusText}\n`);
  }

  if (!res.ok) {
    let body: ApiErrorBody = {};
    try { body = (await res.json()) as ApiErrorBody; } catch { /* non-JSON */ }
    throw mapApiError(res.status, body, opts.url);
  }

  return res;
}

export async function requestJson<T>(config: Config, opts: RequestOpts): Promise<T> {
  const res = await request(config, opts);
  try {
    return (await res.json()) as T;
  } catch {
    const contentType = res.headers.get('content-type') || '';
    throw new CLIError(
      `API returned non-JSON response (${contentType || 'unknown type'}). Server may be experiencing issues.`,
      ExitCode.GENERAL,
    );
  }
}
