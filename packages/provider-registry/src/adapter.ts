import type { ModelInfo, ProviderId } from '@molly/shared';
import type { ValidationResult } from '@molly/shared';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  toolName?: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    argumentsJson: string;
  }>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ChatCompletionRequest {
  modelId: string;
  messages: ChatMessage[];
  tools?: ToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  onToken?: (text: string) => void;
}

export interface ChatCompletionResponse {
  content: string;
  toolCalls: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
  }>;
  inputTokens: number;
  outputTokens: number;
  isEstimatedTokens: boolean;
  finishReason: string;
}

export interface ProviderCredentials {
  apiKey: string;
  accountId?: string;
}

export interface ProviderAdapter {
  readonly providerId: ProviderId;
  validateAndDiscover(
    creds: ProviderCredentials,
    configId: string,
    fetchImpl?: typeof fetch,
  ): Promise<{ validation: ValidationResult; models: ModelInfo[] }>;
  chatComplete(
    creds: ProviderCredentials,
    request: ChatCompletionRequest,
    fetchImpl?: typeof fetch,
  ): Promise<ChatCompletionResponse>;
}
