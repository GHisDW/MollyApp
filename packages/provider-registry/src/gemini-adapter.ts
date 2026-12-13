import type { ModelInfo } from '@molly/shared';
import type { ValidationResult } from '@molly/shared';
import type { ChatCompletionRequest, ChatCompletionResponse, ProviderAdapter, ProviderCredentials } from './adapter.js';

interface GeminiModelItem {
  name: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

export class GeminiProviderAdapter implements ProviderAdapter {
  public readonly providerId = 'google-gemini' as const;
  private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta';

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

    const res = await fetchImpl(`${this.baseUrl}/models?key=${encodeURIComponent(key)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (res.status === 401 || res.status === 403 || res.status === 400) {
      const body = await res.text().catch(() => '');
      return {
        validation: {
          valid: false,
          status: 'invalid',
          message: `Authentication failed (${res.status}): ${body.slice(0, 200)}`,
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
          message: 'Key recognized, but provider returned HTTP 429 rate limit.',
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    if (!res.ok) {
      return {
        validation: {
          valid: false,
          status: 'invalid',
          message: `Provider returned HTTP ${res.status}.`,
          discoveredModelsCount: 0,
        },
        models: [],
      };
    }

    const json = (await res.json()) as { models?: GeminiModelItem[] };
    const now = new Date().toISOString();
    const models: ModelInfo[] = (json.models ?? [])
      .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
      .map((m) => {
        const modelId = m.name.replace(/^models\//, '');
        const isReasoning = /thinking|pro|2\.5|3\./i.test(modelId);
        const isExperimental = /exp|preview|001|002/i.test(modelId);
        return {
          id: `${configId}::${modelId}`,
          providerId: 'google-gemini',
          configId,
          modelId,
          name: m.displayName || modelId,
          description: m.description || '',
          contextWindow: m.inputTokenLimit ?? null,
          maxOutputTokens: m.outputTokenLimit ?? null,
          inputModalities: ['text', 'image'],
          outputModalities: ['text'],
          toolCalling: 'verified',
          streaming: 'verified',
          structuredOutput: 'verified',
          codingCapability: /pro|flash/i.test(modelId) ? 'strong_coding' : 'general',
          reasoningCapability: isReasoning ? 'reasoning' : 'standard',
          availabilityStatus: 'available',
          freeTierEligibility: /flash/i.test(modelId) && !isExperimental ? 'free_tier' : 'mixed',
          rateLimitInfo: null,
          lastVerifiedDate: now,
          enabled: true,
          favorite: /gemini-2\.5-flash$/i.test(modelId),
        };
      });

    // Probe top candidate models to verify whether this specific API key can actually invoke them
    const probeTargets = models
      .filter((m) => /^(gemini-2\.5-flash|gemini-2\.5-pro|gemini-2\.0-flash)$/i.test(m.modelId))
      .slice(0, 3);

    await Promise.all(
      probeTargets.map(async (model) => {
        try {
          const probeRes = await fetchImpl(
            `${this.baseUrl}/models/${encodeURIComponent(model.modelId)}:generateContent?key=${encodeURIComponent(key)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
                generationConfig: { maxOutputTokens: 1 },
              }),
            },
          );
          if (probeRes.status === 429) {
            model.availabilityStatus = 'unavailable';
            model.rateLimitInfo = 'Quota 0 or rate-limited for this API key (HTTP 429)';
            model.enabled = false;
          } else if (probeRes.status === 403 || probeRes.status === 404) {
            model.availabilityStatus = 'unavailable';
            model.rateLimitInfo = `Not accessible with this API key (HTTP ${probeRes.status})`;
            model.enabled = false;
          } else if (probeRes.ok) {
            model.availabilityStatus = 'available';
            model.rateLimitInfo = 'Verified callable with this API key';
          }
        } catch {
          // Ignore transient network errors during probe
        }
      }),
    );

    const verifiedCount = models.filter((m) => m.availabilityStatus === 'available').length;
    return {
      validation: {
        valid: true,
        status: 'valid',
        message: `Connected to Google Gemini API (${verifiedCount}/${models.length} models accessible with this key).`,
        discoveredModelsCount: models.length,
        providerQuotaInfo: 'Not available via API key endpoint; check Google AI Studio.',
      },
      models,
    };
  }

  public async chatComplete(
    creds: ProviderCredentials,
    request: ChatCompletionRequest,
    fetchImpl: typeof fetch = fetch,
  ): Promise<ChatCompletionResponse> {
    const systemMsg = request.messages.find((m) => m.role === 'system')?.content;
    const contents = request.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.role === 'tool') {
          return {
            role: 'user',
            parts: [
              {
                functionResponse: {
                  name: m.toolName ?? 'tool_result',
                  response: { result: m.content },
                },
              },
            ],
          };
        }
        if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
          const parts: Array<Record<string, unknown>> = [];
          if (m.content) parts.push({ text: m.content });
          for (const tc of m.toolCalls) {
            let args: Record<string, unknown> = {};
            try {
              args = JSON.parse(tc.argumentsJson || '{}') as Record<string, unknown>;
            } catch {
              args = { raw: tc.argumentsJson };
            }
            parts.push({ functionCall: { name: tc.name, args } });
          }
          return { role: 'model', parts };
        }
        return {
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        };
      })
      // Gemini requires strict user/model turn alternation — merge adjacent same-role turns.
      .reduce<Array<{ role: string; parts: Array<Record<string, unknown>> }>>((acc, cur) => {
        const prev = acc[acc.length - 1];
        if (prev && prev.role === cur.role) {
          prev.parts.push(...cur.parts);
        } else {
          acc.push({ role: cur.role, parts: [...cur.parts] });
        }
        return acc;
      }, []);

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: request.temperature ?? 0.2,
        ...(request.maxTokens ? { maxOutputTokens: request.maxTokens } : {}),
      },
    };

    if (systemMsg) {
      body.systemInstruction = { parts: [{ text: systemMsg }] };
    }

    if (request.tools && request.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: request.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ];
    }

    const shouldStream = Boolean(request.onToken);
    const endpoint = shouldStream ? 'streamGenerateContent' : 'generateContent';
    const url = `${this.baseUrl}/models/${encodeURIComponent(request.modelId)}:${endpoint}?key=${encodeURIComponent(creds.apiKey.trim())}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(shouldStream ? { Accept: 'text/event-stream' } : {}),
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
    }

    const isEventStream = res.headers.get('content-type')?.includes('text/event-stream') ?? false;

    if (shouldStream && res.body && isEventStream) {
      return this.handleGeminiStream(res, request);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
        finishReason?: string;
      }>;
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
      };
      promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
    };

    if (json.promptFeedback?.blockReason) {
      throw new Error(
        `Gemini blocked this request (${json.promptFeedback.blockReason}): ${json.promptFeedback.blockReasonMessage ?? 'no details'}`,
      );
    }

    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const textParts = parts.filter((p) => typeof p.text === 'string').map((p) => p.text as string);
    const content = textParts.join('');
    if (content && request.onToken) {
      request.onToken(content);
    }

    const toolCalls = parts
      .filter((p) => p.functionCall)
      .map((p, idx) => ({
        id: `gemini_tc_${Date.now()}_${idx}`,
        name: p.functionCall!.name,
        arguments: p.functionCall!.args ?? {},
      }));

    return {
      content,
      toolCalls,
      inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: (json.usageMetadata?.candidatesTokenCount ?? 0) + (json.usageMetadata?.thoughtsTokenCount ?? 0),
      isEstimatedTokens: !json.usageMetadata,
      finishReason: json.candidates?.[0]?.finishReason ?? 'STOP',
    };
  }

  private async handleGeminiStream(
    res: Response,
    request: ChatCompletionRequest,
  ): Promise<ChatCompletionResponse> {
    const encoder = new TextDecoder();
    let buffer = '';
    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('Gemini streaming response has no readable body.');
    }

    let content = '';
    let finishReason = 'STOP';
    const toolCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [];
    let inputTokens = 0;
    let outputTokens = 0;
    let tcIdx = 0;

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
            const chunk = JSON.parse(payload) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
                finishReason?: string;
              }>;
              usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
            };
            const candidate = chunk.candidates?.[0];
            if (candidate?.finishReason) finishReason = candidate.finishReason;
            if (chunk.usageMetadata) {
              inputTokens = chunk.usageMetadata.promptTokenCount ?? 0;
              outputTokens = chunk.usageMetadata.candidatesTokenCount ?? 0;
            }
            const parts = candidate?.content?.parts ?? [];
            for (const part of parts) {
              if (typeof part.text === 'string' && part.text) {
                content += part.text;
                request.onToken?.(part.text);
              }
              if (part.functionCall) {
                toolCalls.push({
                  id: `gemini_tc_${Date.now()}_${tcIdx++}`,
                  name: part.functionCall.name,
                  arguments: part.functionCall.args ?? {},
                });
              }
            }
          } catch {
            // Ignore malformed SSE lines
          }
        }
      }
    } finally {
      reader.releaseLock();
    }

    return {
      content,
      toolCalls,
      inputTokens,
      outputTokens,
      isEstimatedTokens: true,
      finishReason,
    };
  }
}
