import { describe, expect, it } from 'vitest';
import {
  checkModelSupport,
  getProviderAdapter,
  maskApiKey,
  PROVIDER_CATALOG,
  type ModelSupportCheck,
} from '../packages/provider-registry/src/index.js';

interface CapturedFetch {
  lastUrl?: string;
  lastBody?: unknown;
  calls: Array<{ method: string; url: string }>;
}

function capturingFetch(canned: (url: string, method: string) => Response): typeof fetch {
  const cap: CapturedFetch = { calls: [] };
  const fn: typeof fetch = async (url, init) => {
    const u = String(url);
    cap.lastUrl = u;
    cap.lastBody = init?.body ? JSON.parse(String(init.body)) : undefined;
    cap.calls.push({ method: init?.method ?? 'GET', url: u });
    return canned(u, init?.method ?? 'GET');
  };
  return Object.assign(fn, { __cap: cap }) as unknown as typeof fetch;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Provider registry', () => {
  it('exposes the full provider catalog with discovery enabled', () => {
    expect(PROVIDER_CATALOG).toHaveLength(10);
    for (const entry of PROVIDER_CATALOG) {
      expect(entry.supportsModelDiscovery).toBe(true);
      expect(entry.baseUrl.startsWith('https://')).toBe(true);
    }
    expect(PROVIDER_CATALOG.map((p) => p.id)).toEqual([
      'google-gemini',
      'groq',
      'openrouter',
      'cerebras',
      'sambanova',
      'nvidia-nim',
      'mistral',
      'cloudflare-workers-ai',
      'cohere',
      'huggingface',
    ]);
  });

  it('masks API keys safely without exposing secrets', () => {
    expect(maskApiKey('AIzaSyD1234567890abcd')).toBe('AIza••••abcd');
    expect(maskApiKey('gsk_abcdef1234567890')).toBe('gsk_••••7890');
    expect(maskApiKey('short')).toBe('••••••••');
  });

  describe('Gemini adapter', () => {
    it('strips the models/ prefix during discovery and reports modelId', async () => {
      const fetchImpl = capturingFetch(() =>
        jsonResponse({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              displayName: 'Gemini 2.5 Flash',
              inputTokenLimit: 1_048_576,
              outputTokenLimit: 65_536,
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.5-pro',
              displayName: 'Gemini 2.5 Pro',
              inputTokenLimit: 2_097_152,
              outputTokenLimit: 65_536,
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      );
      const adapter = getProviderAdapter('google-gemini');
      const res = await adapter.validateAndDiscover({ apiKey: 'AIzaTestKey12345' }, 'cfg-gemini', fetchImpl);
      expect(res.validation.valid).toBe(true);
      expect(res.models.map((m) => m.modelId)).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro']);
      expect(res.models[0].providerId).toBe('google-gemini');
      expect(res.models[0].configId).toBe('cfg-gemini');
      expect(res.models[0].id).toBe('cfg-gemini::gemini-2.5-flash');
      const cap = (fetchImpl as unknown as { __cap: CapturedFetch }).__cap;
      expect(cap.calls[0].url).toContain('/models?key=');
    });

    it('chatComplete posts to the generateContent endpoint with the bare model id', async () => {
      const cap = capturingFetch(() =>
        jsonResponse({
          candidates: [{ content: { parts: [{ text: 'Hello' }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 8 },
        }),
      );
      const adapter = getProviderAdapter('google-gemini');
      const res = await adapter.chatComplete(
        { apiKey: 'AIzaTestKey12345' },
        {
          modelId: 'gemini-2.5-flash',
          messages: [{ role: 'user', content: 'Hello' }],
          temperature: 0.2,
        },
        cap,
      );
      expect(res.content).toBe('Hello');
      const url = cap.__cap!.lastUrl as string;
      expect(url).toContain('/models/gemini-2.5-flash:generateContent');
      expect(url).toContain('?key=');
      expect(url).not.toContain('models/models/');
      const body = cap.__cap!.lastBody as Record<string, unknown>;
      expect(body.contents).toBeDefined();
    });

    it('rejects an invalid Gemini key with status invalid', async () => {
      const fetchImpl = capturingFetch(() => new Response('Unauthorized', { status: 401 }));
      const adapter = getProviderAdapter('google-gemini');
      const res = await adapter.validateAndDiscover({ apiKey: 'bad' }, 'cfg', fetchImpl);
      expect(res.validation.valid).toBe(false);
      expect(res.validation.status).toBe('invalid');
      expect(res.models).toHaveLength(0);
    });
  });

  describe('OpenAI-compatible adapters', () => {
    it('discovers Groq models from a {data: [...]} response', async () => {
      const fetchImpl = capturingFetch(() =>
        jsonResponse({
          data: [
            { id: 'llama-3.3-70b-versatile', context_length: 131072 },
            { id: 'deepseek-r1-distill-llama-70b', context_length: 131072 },
          ],
        }),
      );
      const adapter = getProviderAdapter('groq');
      const res = await adapter.validateAndDiscover({ apiKey: 'gsk_test' }, 'cfg-groq', fetchImpl);
      expect(res.validation.valid).toBe(true);
      expect(res.models.map((m) => m.modelId)).toEqual([
        'llama-3.3-70b-versatile',
        'deepseek-r1-distill-llama-70b',
      ]);
      expect(res.models[0].providerId).toBe('groq');
      expect(res.models[0].contextWindow).toBe(131072);
      const cap = (fetchImpl as unknown as { __cap: CapturedFetch }).__cap;
      expect(cap.calls[0].url).toBe('https://api.groq.com/openai/v1/models');
    });

    it('discovers OpenRouter models and flags :free models', async () => {
      const fetchImpl = capturingFetch(() =>
        jsonResponse({
          data: [
            { id: 'anthropic/claude-sonnet-4', pricing: { prompt: '15', completion: '75' } },
            { id: 'deepseek/deepseek-chat:free', pricing: { prompt: '0', completion: '0' } },
          ],
        }),
      );
      const adapter = getProviderAdapter('openrouter');
      const res = await adapter.validateAndDiscover({ apiKey: 'sk-or-test' }, 'cfg-or', fetchImpl);
      expect(res.models.map((m) => [m.modelId, m.freeTierEligibility])).toEqual([
        ['anthropic/claude-sonnet-4', 'paid_only'],
        ['deepseek/deepseek-chat:free', 'free_tier'],
      ]);
    });

    it('chatComplete posts an OpenAI-format chat body', async () => {
      const cap = capturingFetch(() =>
        jsonResponse({
          choices: [{ message: { content: 'hi' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 5, completion_tokens: 4 },
        }),
      );
      const adapter = getProviderAdapter('groq');
      const res = await adapter.chatComplete(
        { apiKey: 'gsk_test' },
        {
          modelId: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a coder' },
            { role: 'user', content: 'write code' },
          ],
          temperature: 0.7,
          maxTokens: 512,
          tools: [{ name: 'write_file', description: '', parameters: {} }],
        },
        cap,
      );
      expect(res.content).toBe('hi');
      const url = cap.__cap!.lastUrl as string;
      expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
      const body = cap.__cap!.lastBody as Record<string, unknown>;
      expect(body.model).toBe('llama-3.3-70b-versatile');
      expect(body.stream).toBe(false);
      expect(Array.isArray(body.messages)).toBe(true);
      expect(body.messages![0]).toEqual({ role: 'system', content: 'You are a coder' });
      expect(Array.isArray(body.tools)).toBe(true);
      expect(res.inputTokens).toBe(5);
      expect(res.outputTokens).toBe(4);
    });

    it('rejects an invalid key with status invalid', async () => {
      const fetchImpl = capturingFetch(() => new Response('Unauthorized', { status: 401 }));
      const adapter = getProviderAdapter('groq');
      const res = await adapter.validateAndDiscover({ apiKey: 'gsk_bad' }, 'cfg', fetchImpl);
      expect(res.validation.valid).toBe(false);
      expect(res.validation.status).toBe('invalid');
    });

    it('handles a rate-limited key gracefully', async () => {
      const fetchImpl = capturingFetch(() => new Response('Too many', { status: 429 }));
      const adapter = getProviderAdapter('groq');
      const res = await adapter.validateAndDiscover({ apiKey: 'gsk_limited' }, 'cfg', fetchImpl);
      expect(res.validation.valid).toBe(true);
      expect(res.validation.status).toBe('rate_limited');
    });
  });

  describe('checkModelSupport (does the provider still support this model?)', () => {
    it('returns supported when the model is in the provider catalogue', async () => {
      const fetchImpl = capturingFetch(() =>
        jsonResponse({ data: [{ id: 'llama-3.3-70b-versatile' }, { id: 'mixtral-8x7b' }] }),
      );
      const res = (await checkModelSupport(
        'groq',
        'llama-3.3-70b-versatile',
        { apiKey: 'gsk_test' },
        fetchImpl,
      )) as ModelSupportCheck;
      expect(res.supported).toBe(true);
      expect(res.status).toBe('supported');
      expect(res.providerId).toBe('groq');
      expect(res.modelId).toBe('llama-3.3-70b-versatile');
      expect(res.checkedAt).toBeDefined();
    });

    it('returns unsupported when the model is no longer listed by the provider', async () => {
      const fetchImpl = capturingFetch(() => jsonResponse({ data: [{ id: 'llama-3.3-70b-versatile' }] }));
      const res = (await checkModelSupport(
        'groq',
        'gpt-4',
        { apiKey: 'gsk_test' },
        fetchImpl,
      )) as ModelSupportCheck;
      expect(res.supported).toBe(false);
      expect(res.status).toBe('unsupported');
      expect(res.note).toContain('gpt-4');
    });

    it('returns unknown when the API key is invalid', async () => {
      const fetchImpl = capturingFetch(() => new Response('Unauthorized', { status: 401 }));
      const res = (await checkModelSupport(
        'groq',
        'llama-3.3-70b-versatile',
        { apiKey: 'gsk_bad' },
        fetchImpl,
      )) as ModelSupportCheck;
      expect(res.supported).toBe(false);
      expect(res.status).toBe('unknown');
    });

    it('works for Gemini by matching the bare modelId after prefix stripping', async () => {
      const fetchImpl = capturingFetch(() =>
        jsonResponse({
          models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }],
        }),
      );
      const res = (await checkModelSupport(
        'google-gemini',
        'gemini-2.5-flash',
        { apiKey: 'AIzaTestKey12345' },
        fetchImpl,
      )) as ModelSupportCheck;
      expect(res.supported).toBe(true);
      expect(res.status).toBe('supported');
    });
  });

});

  describe('Streaming chat', () => {
    function sseResponse(textChunks: string[]): Response {
      const encoder = new TextEncoder();
      const lines: string[] = [];
      for (const tc of textChunks) {
        lines.push(`data: ${JSON.stringify({ choices: [{ delta: { content: tc } }] })}\n\n`);
      }
      lines.push('data: [DONE]\n\n');
      return new Response(encoder.encode(lines.join('')), {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }

    it('streams OpenAI-compatible content tokens incrementally via onToken', async () => {
      const emitted: string[] = [];
      const fetchImpl = capturingFetch(() => sseResponse(['Hello', ' world', '!']));
      const adapter = getProviderAdapter('groq');
      const res = await adapter.chatComplete(
        { apiKey: 'gsk_test' },
        {
          modelId: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: 'hi' }],
          onToken: (t) => emitted.push(t),
        },
        fetchImpl,
      );
      expect(res.content).toBe('Hello world!');
      expect(emitted).toEqual(['Hello', ' world', '!']);
      const url = (fetchImpl as unknown as { __cap: CapturedFetch }).__cap!.lastUrl as string;
      expect(url).toContain('/chat/completions');
      const body = (fetchImpl as unknown as { __cap: CapturedFetch }).__cap!.lastBody as Record<string, unknown>;
      expect(body.stream).toBe(true);
    });

    it('streams Gemini content tokens incrementally via onToken', async () => {
      const emitted: string[] = [];
      const chunks = [
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] }),
        JSON.stringify({ candidates: [{ content: { parts: [{ text: ' there' }] } }] }),
      ];
      const encoder = new TextEncoder();
      const lines = chunks.map((c) => `data: ${c}\n\n`);
      lines.push('data: [DONE]\n\n');
      const fetchImpl = capturingFetch(() =>
        new Response(encoder.encode(lines.join('')), {
          headers: { 'Content-Type': 'text/event-stream' },
        }),
      );
      const adapter = getProviderAdapter('google-gemini');
      const res = await adapter.chatComplete(
        { apiKey: 'AIzaTestKey12345' },
        {
          modelId: 'gemini-2.5-flash',
          messages: [{ role: 'user', content: 'hi' }],
          onToken: (t) => emitted.push(t),
        },
        fetchImpl,
      );
      expect(res.content).toBe('Hi there');
      expect(emitted).toEqual(['Hi', ' there']);
      const url = (fetchImpl as unknown as { __cap: CapturedFetch }).__cap!.lastUrl as string;
      expect(url).toContain(':streamGenerateContent');
    });
  });

