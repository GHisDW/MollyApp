import type {
  ModelInfo,
  ModelSupportCheck,
  ModelSupportStatus,
  ProviderId,
  ValidationResult,
} from '@molly/shared';
import type { ProviderAdapter, ProviderCredentials } from './adapter.js';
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

export interface CheckModelSupportInput {
  providerId: ProviderId;
  modelId: string;
  apiKey: string;
  accountId?: string;
}

/**
 * Ask a provider whether it still supports a given model.
 *
 * It lists the provider's current model catalogue (via the adapter's discovery
 * endpoint) and reports whether `modelId` is still offered. This answers "does
 * the provider still support this model?" without committing to a chat call.
 */
export async function checkModelSupport(
  providerId: ProviderId,
  modelId: string,
  creds: ProviderCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<ModelSupportCheck> {
  const adapter = getProviderAdapter(providerId);
  const checkedAt = new Date().toISOString();

  let validation: ValidationResult;
  let models: ModelInfo[];
  try {
    const result = await adapter.validateAndDiscover(creds, 'model-support-check', fetchImpl);
    validation = result.validation;
    models = result.models;
  } catch (err) {
    return {
      providerId,
      modelId,
      supported: false,
      status: 'unknown',
      note: err instanceof Error ? err.message : 'Unable to query provider catalogue.',
      checkedAt,
    };
  }

  if (!validation.valid) {
    // If rate-limited, treat as unknown (provider is temporarily unreachable),
    // otherwise return the validation status directly.
    if (validation.status === 'rate_limited') {
      return {
        providerId,
        modelId,
        supported: false,
        status: 'unknown',
        note: validation.message || 'Provider is rate-limited; retry later.',
        checkedAt,
      };
    }
    return {
      providerId,
      modelId,
      supported: false,
      status: 'unknown',
      note: validation.message,
      checkedAt,
    };
  }

  const match = models.find((m) => m.modelId === modelId || m.id.endsWith(`::${modelId}`));
  if (!match) {
    return {
      providerId,
      modelId,
      supported: false,
      status: 'unsupported',
      note: `Model "${modelId}" is not in ${providerId}'s current model catalogue.`,
      checkedAt,
    };
  }

  const status = availabilityToSupportStatus(match.availabilityStatus);
  return {
    providerId,
    modelId,
    supported: status === 'supported',
    status,
    note: match.rateLimitInfo ?? undefined,
    checkedAt,
  };
}

function availabilityToSupportStatus(s: ModelInfo['availabilityStatus']): ModelSupportStatus {
  switch (s) {
    case 'available':
      return 'supported';
    case 'deprecated':
      return 'deprecated';
    case 'unavailable':
      return 'unsupported';
    default:
      return 'unknown';
  }
}

export * from './catalog.js';
export * from './adapter.js';
export * from './gemini-adapter.js';
export * from './openai-compatible-adapter.js';
