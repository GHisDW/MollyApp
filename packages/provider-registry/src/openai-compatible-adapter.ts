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

interface StreamDelta {
  content?: string;
  finish_reason?: string;
  tool_calls?: Array<{
    index?: number;
    id?: string;
    function?: { name?: string; arguments?: string };
  }>;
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

  private async *parseSseStream(
    res: Response,
  ): AsyncGenerator<{
    delta?: StreamDelta;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  }> {
    const encoder = new TextDecoder();
    let buffer = '';
    const reader = res.body?.getReader();
    if (!reader) return;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += encoder.decode(value, { stream: true });
        let newlineIdx: number;
        while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const chunk = JSON.parse(payload);
            const choice = chunk.choices?.[0];
            yield {
              delta: choice?.delta ?? undefined,
              usage: chunk.usage ?? undefined,
            };
          } catch {
            // Ignore malformed SSE lines
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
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

    const shouldStream = Boolean(request.onToken);

    const body: Record<string, unknown> = {
      model: request.modelId,
      messages,
      temperature: request.temperature ?? 0.2,
      stream: shouldStream,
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
        ...(shouldStream ? { Accept: 'text/event-stream' } : {}),
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${this.providerId} API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const isEventStream = res.headers.get('content-type')?.includes('text/event-stream') ?? false;

    if (shouldStream && res.body && isEventStream) {
      let content = '';
      let finishReason = 'stop';
      let promptTokens = 0;
      let completionTokens = 0;
      // Track streaming tool calls by index, merging delta args across chunks
      const streamingToolCalls = new Map<
        number,
        { id: string | null; name: string | null; args: string }
      >();

      for await (const chunk of this.parseSseStream(res)) {
        const delta = chunk.delta ?? {};
        const c = typeof delta.content === 'string' ? delta.content : '';
        if (c) {
          content += c;
          request.onToken?.(c);
        }
        if (delta.finish_reason) finishReason = delta.finish_reason;
        if (chunk.usage) {
          promptTokens = chunk.usage.prompt_tokens ?? 0;
          completionTokens = chunk.usage.completion_tokens ?? 0;
        }
        for (const tc of delta.tool_calls ?? []) {
          const idx = tc.index ?? 0;
          const existing = streamingToolCalls.get(idx) ?? { id: null, name: null, args: '' };
          if (tc.id) existing.id = tc.id;
          if (tc.function?.name) existing.name = tc.function.name;
          existing.args += tc.function?.arguments ?? '';
          streamingToolCalls.set(idx, existing);
        }
      }

      const toolCalls = Array.from(streamingToolCalls.values())
        .filter((tc) => tc.name)
        .map((tc) => {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(tc.args || '{}');
          } catch {
            parsed = { raw: tc.args };
          }
          return {
            id: tc.id ?? `call_${Date.now()}`,
            name: tc.name!,
            arguments: parsed,
          };
        });

      return {
        content,
        toolCalls,
        inputTokens: promptTokens,
        outputTokens: completionTokens,
        isEstimatedTokens: true,
        finishReason,
      };
    }

    // Non-streaming path (also fallback when streaming was requested but no body stream).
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
