import type { ProviderId } from '@molly/shared';
import type { ProviderAdapter } from './adapter.js';
import { GeminiProviderAdapter } from './gemini-adapter.js';
import { OpenAICompatibleAdapter } from './openai-compatible-adapter.js';

const adapters = new Map<ProviderId, ProviderAdapter>();

export function getProviderAdapter(providerId: ProviderId): ProviderAdapter {
  let adapter = adapters.get(providerId);
  if (!adapter) {
    adapter = providerId === 'google-gemini' ? new GeminiProviderAdapter() : new OpenAICompatibleAdapter(providerId);
    adapters.set(providerId, adapter);
  }
  return adapter;
}

export * from './catalog.js';
export * from './adapter.js';
export * from './gemini-adapter.js';
export * from './openai-compatible-adapter.js';
