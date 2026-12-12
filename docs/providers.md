# AI Provider Research & Verification Notes

> Accessed: 2026-12-13
> Policy: Do not invent APIs, model capabilities, free quotas, or provider limitations. Clearly distinguish provider-reported data, Molly's estimated usage, and unknown information.

## Summary of Investigated Providers

| Provider | Auth Method | Base URL / Endpoint | Model Discovery | Tool Calling | Free-Tier Notes |
| --- | --- | --- | --- | --- | --- |
| **Google Gemini API** | `key` query param or `x-goog-api-key` header | `https://generativelanguage.googleapis.com/v1beta` | `GET /v1beta/models` | Supported via `tools[].functionDeclarations` & `toolConfig` | Free tier available via Google AI Studio (subject to Google's current rate limits & region eligibility) |
| **Groq** | Bearer Token (`gsk_...`) | `https://api.groq.com/openai/v1` | `GET /models` | OpenAI-compatible `tools` on supported models | Free tier available with rate limits (RPM/TPM/RPD vary by model) |
| **OpenRouter** | Bearer Token (`sk-or-...`) | `https://openrouter.ai/api/v1` | `GET /models` | OpenAI-compatible `tools` on supported models | Free models (`:free` suffix) and pay-as-you-go; exposes pricing/context in `/models` |
| **Cerebras** | Bearer Token | `https://api.cerebras.ai/v1` | `GET /v1/models` (public catalog `/public/v1/models`) | OpenAI-compatible `tools` on supported models | Free tier available with rate limits |
| **SambaNova** | Bearer Token | `https://api.sambanova.ai/v1` | `GET /v1/models` (OpenAI-compatible) | OpenAI-compatible `tools` on supported models | Free tier / developer tier available subject to current limits |
| **NVIDIA NIM** | Bearer Token (`nvapi-...`) | `https://integrate.api.nvidia.com/v1` | `GET /v1/models` | OpenAI-compatible `tools` on supported models | Developer trial credits / rate-limited free access via build.nvidia.com |
| **Mistral AI** | Bearer Token | `https://api.mistral.ai/v1` | `GET /v1/models` | OpenAI-compatible `tools` on supported models | Experiment/free tier ("La Plateforme") with rate limits |
| **Cloudflare Workers AI** | Bearer Token + Account ID | `https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1` (OpenAI-compat) | `GET /client/v4/accounts/{accountId}/ai/models/search` | Supported on compatible models | Free daily Neurons allocation on Cloudflare Workers AI |
| **Cohere** | Bearer Token | `https://api.cohere.com/v2` (OpenAI-compat at `/compatibility/v1`) | `GET /v1/models` | Supported on Command R / Command A models | Trial API key (rate-limited, non-commercial) |
| **Hugging Face** | Bearer Token (`hf_...`) | `https://router.huggingface.co/v1` (Inference Providers) | Curated / HF Hub API | OpenAI-compatible on supported models | Free monthly inference credits on Hugging Face |

## Sources
- Google Gemini API REST & Models: https://ai.google.dev/api/models
- Google Gemini Function Calling: https://ai.google.dev/gemini-api/docs/function-calling
- Groq OpenAI Compatibility & Models: https://console.groq.com/docs/openai
- OpenRouter Models API: https://openrouter.ai/docs/api-reference/list-available-models
- Cerebras Inference API: https://inference-docs.cerebras.ai/
- SambaNova Cloud Docs: https://docs.sambanova.ai/
- NVIDIA NIM Cloud API: https://docs.api.nvidia.com/
- Mistral AI API: https://docs.mistral.ai/api/
- Cloudflare Workers AI: https://developers.cloudflare.com/workers-ai/
- Cohere API: https://docs.cohere.com/
- Hugging Face Inference Providers: https://huggingface.co/docs/inference-providers/
