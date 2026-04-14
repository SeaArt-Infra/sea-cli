import type { Config } from '../config/schema';

/**
 * POST /v1/generation — create a generation task
 */
export function generationEndpoint(config: Config): string {
  return `${config.multimodalBaseUrl}/v1/generation`;
}

/**
 * GET /v1/generation/task/{id} — query task status
 */
export function taskEndpoint(config: Config, taskId: string): string {
  return `${config.multimodalBaseUrl}/v1/generation/task/${taskId}`;
}

/**
 * POST /llm/v1/chat/completions — LLM chat
 */
export function chatEndpoint(config: Config): string {
  return `${config.llmBaseUrl}/v1/chat/completions`;
}

/**
 * GET /llm/v1/models — list available LLM models
 */
export function modelsEndpoint(config: Config): string {
  return `${config.llmBaseUrl}/v1/models`;
}
