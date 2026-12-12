import type { ModelInfo, ProviderId } from '@molly/shared';
import type { ValidationResult } from '@molly/shared';
import type { ChatCompletionRequest, ChatCompletionResponse, ProviderAdapter, ProviderCredentials } from './adapter.js';
import { getProviderCatalogEntry } from './catalog.js';

interface OpenAIModelItem {
  id: string;
  name?: string;
  description?: string;
  context_length?: number;
  top_provider?: { max_completion_tokens?: number };
  pricing?: { prompt?: string; completion?: string };
}

export class OpenAICompatibleAdapter implements ProviderAdapter {
  public readonly providerId: ProviderId;

  constructor(providerId: ProviderId) {
    this.providerId = providerId;
  }

  private getBaseUrl(creds: ProviderCredentials): string {
    const entry = getProviderCatalogEntry(this.providerId);
    if (this.providerId === 'cloudflare-workers-ai') {
      if (!creds.accountId?.trim()) {
        throw new Error('Cloudflare Workers AI requires an Account ID.');
      }
      return `${entry.baseUrl}/accounts/${encodeURIComponent(creds.accountId.trim())}/ai/v1`;
    }
    return entry.baseUrl;
  }

  private resolveUrl(base: string, path?: string): string {
    if (!path) return base;
    if (/^https?:\/\//i.test(path)) return path;
    return `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
  }

  private getChatUrl(creds: ProviderCredentials): string {
    const entry = getProviderCatalogEntry(this.providerId);
    const base = this.getBaseUrl(creds);
    return this.resolveUrl(base, entry.chatUrlPath ?? '/chat/completions');
  }

  private getModelsUrl(creds: ProviderCredentials): string {
    const entry = getProviderCatalogEntry(this.providerId);
    const base = this.getBaseUrl(creds);
    if (entry.modelsUrl) {
      return this.resolveUrl(base, entry.modelsUrl);
    }
    if (this.providerId === 'cloudflare-workers-ai') {
      if (!creds.accountId?.trim()) {
        throw new Error('Cloudflare Workers AI requires an Account ID.');
      }
      return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(creds.accountId.trim())}/ai/models/search`;
    }
    return `${base}/models`;
  }

  public async validateAndDiscover(
    creds: ProviderCredentials,
    configId: string,
    fetchImpl: typeof fetch = fetch,
  ): Promise<{ validation: ValidationResult; models: ModelInfo[] }> {
    const key = creds.apiKey.trim();
    if (!key) {
      return {
        validation: { valid: false, status: 'invalid', message: 'API key is empty.', discoveredModelsCount: 0 },
        models: [],
      };
    }

    let modelsUrl: string;
    try {
      modelsUrl = this.getModelsUrl(creds);
    } catch (err) {
      return {
        validation: {
          valid: false,
          status: 'invalid',
          message: err instanceof Error ? err.message : 'Invalid provider configuration.',
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    const res = await fetchImpl(modelsUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
    });

    if (res.status === 401 || res.status === 403) {
      return {
        validation: {
          valid: false,
          status: 'invalid',
          message: `Authentication rejected by ${this.providerId} (HTTP ${res.status}).`,
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    if (res.status === 429) {
      return {
        validation: {
          valid: true,
          status: 'rate_limited',
          message: 'API key accepted, but rate limit reached (HTTP 429).',
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return {
        validation: {
          valid: false,
          status: 'invalid',
          message: `Provider returned HTTP ${res.status}: ${body.slice(0, 180)}`,
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    const json = (await res.json()) as { data?: OpenAIModelItem[]; result?: OpenAIModelItem[]; models?: OpenAIModelItem[] };
    const rawList = json.data ?? json.result ?? json.models ?? [];
    const now = new Date().toISOString();

    const models: ModelInfo[] = rawList.slice(0, 200).map((m) => {
      const id = m.id || m.name || 'unknown';
      const isFreeOpenRouter = this.providerId === 'openrouter' && (id.endsWith(':free') || m.pricing?.prompt === '0');
      const isCoder = /coder|codestral|code|qwen.*coder|deepseek/i.test(id);
      const isReasoning = /r1|reason|thinking|o1|o3|qwq/i.test(id);

      return {
        id: `${configId}::${id}`,
        providerId: this.providerId,
        configId,
        modelId: id,
        name: m.name || id,
        description: m.description || '',
        contextWindow: m.context_length ?? null,
        maxOutputTokens: m.top_provider?.max_completion_tokens ?? null,
        inputModalities: ['text'],
        outputModalities: ['text'],
        toolCalling: /embed|whisper|tts|moderation|guard/i.test(id) ? 'unsupported' : 'unknown',
        streaming: 'verified',
        structuredOutput: 'unknown',
        codingCapability: isCoder ? 'strong_coding' : 'general',
        reasoningCapability: isReasoning ? 'reasoning' : 'standard',
        availabilityStatus: 'available',
        freeTierEligibility: isFreeOpenRouter ? 'free_tier' : this.providerId === 'openrouter' ? 'paid_only' : 'unknown',
        rateLimitInfo: null,
        lastVerifiedDate: now,
        enabled: true,
        favorite: false,
      };
    });

    return {
      validation: {
        valid: true,
        status: 'valid',
        message: `Connected to ${getProviderCatalogEntry(this.providerId).name} (${models.length} models discovered).`,
        discoveredModelsCount: models.length,
        providerQuotaInfo: 'Not available from provider',
      },
      models,
    };
  }

  public async chatComplete(
    creds: ProviderCredentials,
    request: ChatCompletionRequest,
    fetchImpl: typeof fetch = fetch,
  ): Promise<ChatCompletionResponse> {
    const messages = request.messages.map((m) => {
      if (m.role === 'tool') {
        return { role: 'tool', tool_call_id: m.toolCallId ?? 'call_0', content: m.content };
      }
      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: { name: tc.name, arguments: tc.argumentsJson },
          })),
        };
      }
      return { role: m.role, content: m.content };
    });

    const body: Record<string, unknown> = {
      model: request.modelId,
      messages,
      temperature: request.temperature ?? 0.2,
      stream: false,
      ...(request.maxTokens ? { max_tokens: request.maxTokens } : {}),
    };

    if (request.tools && request.tools.length > 0) {
      body.tools = request.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));
    }

    const res = await fetchImpl(this.getChatUrl(creds), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${this.providerId} API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const json = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
        };
        finish_reason?: string;
      }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const choice = json.choices?.[0];
    const content = choice?.message?.content ?? '';
    if (content && request.onToken) {
      request.onToken(content);
    }

    const toolCalls = (choice?.message?.tool_calls ?? []).map((tc) => {
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(tc.function.arguments || '{}');
      } catch {
        parsed = { raw: tc.function.arguments };
      }
      return {
        id: tc.id,
        name: tc.function.name,
        arguments: parsed,
      };
    });

    return {
      content,
      toolCalls,
      inputTokens: json.usage?.prompt_tokens ?? 0,
      outputTokens: json.usage?.completion_tokens ?? 0,
      isEstimatedTokens: !json.usage,
      finishReason: choice?.finish_reason ?? 'stop',
    };
  }
}
