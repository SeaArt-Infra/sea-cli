import type { GlobalFlags } from '../../../types/flags';

export interface ProviderDef {
  provider: string;
  models: readonly string[];
  buildBody(model: string, prompt: string, flags: GlobalFlags): Record<string, unknown>;
}

export const _registry = new Map<string, ProviderDef>();

export function registerProvider(def: ProviderDef): void {
  for (const model of def.models) {
    _registry.set(model, def);
  }
}
