/**
 * Provider registry for image generation models.
 *
 * To add a new provider:
 *   1. Create src/commands/generate/providers/<provider>.ts
 *   2. Import { registerProvider } from './store' and call it
 *   3. Add an import for your file at the bottom of this file
 */

// Providers must be imported before any registry query.
// esbuild inlines modules — explicit imports here guarantee
// registerProvider() calls happen before getProvider()/allModels().
import './seaart';
import './volces';

export type { ProviderDef } from './store';
export { registerProvider } from './store';
import { _registry } from './store';

/** Look up the provider for a given model ID. Returns undefined if unknown. */
export function getProvider(model: string) {
  return _registry.get(model);
}

/** All registered model IDs in registration order */
export function allModels(): string[] {
  return Array.from(_registry.keys());
}

/** All registered model IDs grouped by provider name */
export function modelsByProvider(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [model, def] of _registry) {
    const list = out.get(def.provider) ?? [];
    list.push(model);
    out.set(def.provider, list);
  }
  return out;
}
