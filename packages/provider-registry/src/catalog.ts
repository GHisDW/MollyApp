import type { ProviderCatalogEntry, ProviderId } from '@molly/shared';

export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'google-gemini',
    name: 'Google Gemini API',
    shortDescription: 'Official Google AI Studio / Gemini REST API with multimodal & tool calling.',
    websiteUrl: 'https://ai.google.dev/',
    apiKeyUrl: 'https://aistudio.google.com/apikey',
    authMethod: 'api_key',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    freeTierSummary: 'Free tier available in eligible regions via Google AI Studio with RPM/TPM/RPD limits.',
    supportsModelDiscovery: true,
    keyPrefixHint: 'AIza...',
  },
  {
    id: 'groq',
    name: 'Groq',
    shortDescription: 'Ultra-low-latency LPU inference with OpenAI-compatible API.',
    websiteUrl: 'https://groq.com/',
    apiKeyUrl: 'https://console.groq.com/keys',
    authMethod: 'api_key',
    baseUrl: 'https://api.groq.com/openai/v1',
    freeTierSummary: 'Free developer tier available with per-model RPM/TPM/RPD rate limits.',
    supportsModelDiscovery: true,
    keyPrefixHint: 'gsk_...',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    shortDescription: 'Unified gateway to hundreds of open & frontier models with :free options.',
    websiteUrl: 'https://openrouter.ai/',
    apiKeyUrl: 'https://openrouter.ai/keys',
    authMethod: 'api_key',
    baseUrl: 'https://openrouter.ai/api/v1',
    freeTierSummary: 'Includes curated :free models (rate-limited) alongside pay-as-you-go models.',
    supportsModelDiscovery: true,
    keyPrefixHint: 'sk-or-...',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    shortDescription: 'High-throughput wafer-scale inference for Llama and Qwen models.',
    websiteUrl: 'https://cerebras.ai/',
    apiKeyUrl: 'https://cloud.cerebras.ai/',
    authMethod: 'api_key',
    baseUrl: 'https://api.cerebras.ai/v1',
    freeTierSummary: 'Free tier available with daily/minute token rate limits.',
    supportsModelDiscovery: true,
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    shortDescription: 'Fast RDU cloud inference with OpenAI-compatible chat & tool endpoints.',
    websiteUrl: 'https://sambanova.ai/',
    apiKeyUrl: 'https://cloud.sambanova.ai/apis',
    authMethod: 'api_key',
    baseUrl: 'https://api.sambanova.ai/v1',
    freeTierSummary: 'Free developer tier available subject to current SambaCloud limits.',
    supportsModelDiscovery: true,
  },
  {
    id: 'nvidia-nim',
    name: 'NVIDIA NIM',
    shortDescription: 'Hosted NVIDIA NIM inference endpoints for open foundation models.',
    websiteUrl: 'https://build.nvidia.com/',
    apiKeyUrl: 'https://build.nvidia.com/',
    authMethod: 'api_key',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    freeTierSummary: 'Developer trial access / credits available via NVIDIA Build.',
    supportsModelDiscovery: true,
    keyPrefixHint: 'nvapi-...',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    shortDescription: 'Mistral & Codestral models via La Plateforme OpenAI-compatible API.',
    websiteUrl: 'https://mistral.ai/',
    apiKeyUrl: 'https://console.mistral.ai/api-keys/',
    authMethod: 'api_key',
    baseUrl: 'https://api.mistral.ai/v1',
    freeTierSummary: 'Experiment tier available on La Plateforme with rate limits.',
    supportsModelDiscovery: true,
  },
  {
    id: 'cloudflare-workers-ai',
    name: 'Cloudflare Workers AI',
    shortDescription: 'Serverless edge AI inference with OpenAI-compatible endpoints.',
    websiteUrl: 'https://developers.cloudflare.com/workers-ai/',
    apiKeyUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    authMethod: 'api_key_and_account_id',
    baseUrl: 'https://api.cloudflare.com/client/v4',
    freeTierSummary: 'Free daily Neurons allocation included on Cloudflare Workers AI.',
    supportsModelDiscovery: true,
  },
  {
    id: 'cohere',
    name: 'Cohere',
    shortDescription: 'Enterprise Command models with tool use and RAG capabilities.',
    websiteUrl: 'https://cohere.com/',
    apiKeyUrl: 'https://dashboard.cohere.com/api-keys',
    authMethod: 'api_key',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    freeTierSummary: 'Free trial API key available (rate-limited, non-commercial).',
    supportsModelDiscovery: true,
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    shortDescription: 'Hugging Face Inference Providers unified OpenAI-compatible router.',
    websiteUrl: 'https://huggingface.co/',
    apiKeyUrl: 'https://huggingface.co/settings/tokens',
    authMethod: 'api_key',
    baseUrl: 'https://router.huggingface.co/v1',
    freeTierSummary: 'Free monthly serverless inference credits for Hugging Face accounts.',
    supportsModelDiscovery: true,
    keyPrefixHint: 'hf_...',
  },
];

export function getProviderCatalogEntry(id: ProviderId): ProviderCatalogEntry {
  const found = PROVIDER_CATALOG.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unknown provider: ${id}`);
  }
  return found;
}

export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
