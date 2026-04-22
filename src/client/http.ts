import type { Config } from '../config/schema';
import type { ApiErrorBody } from '../errors/api';
import { CLIError } from '../errors/base';
import { ExitCode } from '../errors/codes';
import { mapApiError } from '../errors/api';
import { resolveApiKey } from '../auth/resolver';
import { CLI_VERSION } from '../version';

export interface RequestOpts {
  url: string;
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeout?: number;
  noAuth?: boolean;
  /** Max retry attempts on network errors or 5xx. Default: 3. Set to 0 to disable. */
  retry?: number;
}

const RETRY_DELAYS_MS = [1000, 2000, 4000];

function isRetryable(err: unknown): boolean {
  if (err instanceof CLIError) return err.exitCode === ExitCode.NETWORK;
  return true; // raw fetch errors (TypeError etc.)
}

async function doFetch(config: Config, opts: RequestOpts): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': `sac-cli/${CLI_VERSION}`,
    ...opts.headers,
  };

  if (!opts.noAuth) {
    const resolved = resolveApiKey(config);
    headers['Authorization'] = `Bearer ${resolved.token}`;

    if (config.verbose) {
      process.stderr.write(`> ${opts.method ?? 'GET'} ${opts.url}\n`);
      process.stderr.write(`> Auth: ${resolved.token.slice(0, 8)}...\n`);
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
    const err = mapApiError(res.status, body, opts.url);
    // 5xx is retryable; 4xx is not
    if (res.status >= 500) throw new CLIError(err.message, ExitCode.NETWORK, err.hint);
    throw err;
  }

  return res;
}

export async function request(config: Config, opts: RequestOpts): Promise<Response> {
  const isGet = (opts.method ?? 'GET').toUpperCase() === 'GET';
  const maxRetries = opts.retry ?? (isGet ? 3 : 0);
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await doFetch(config, opts);
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries && isRetryable(err)) {
        await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt] ?? 4000));
        continue;
      }
      throw err;
    }
  }

  throw lastErr;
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
