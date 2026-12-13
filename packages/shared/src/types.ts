export type ExecutionMode = 'ask_before_command' | 'full_autonomous';

export type NavSection =
  | 'agent'
  | 'projects'
  | 'artifacts'
  | 'research'
  | 'history'
  | 'providers'
  | 'usage'
  | 'settings';

export type ThemeMode = 'dark' | 'light';
export type AccentColor = 'violet' | 'purple' | 'indigo';

export type ProviderId =
  | 'google-gemini'
  | 'groq'
  | 'openrouter'
  | 'cerebras'
  | 'sambanova'
  | 'nvidia-nim'
  | 'mistral'
  | 'cloudflare-workers-ai'
  | 'cohere'
  | 'huggingface';

export type AuthMethod = 'api_key' | 'api_key_and_account_id';

export type ValidationStatus = 'unvalidated' | 'validating' | 'valid' | 'invalid' | 'expired' | 'rate_limited';

export type CapabilityLevel = 'verified' | 'limited' | 'unsupported' | 'unknown';

export interface ProviderCatalogEntry {
  id: ProviderId;
  name: string;
  shortDescription: string;
  websiteUrl: string;
  apiKeyUrl: string;
  authMethod: AuthMethod;
  baseUrl: string;
  freeTierSummary: string;
  supportsModelDiscovery: boolean;
  keyPrefixHint?: string;
  // Optional endpoint overrides for providers whose model-discovery or chat
  // URLs deviate from the OpenAI-compatible `{baseUrl}/models` and
  // `{baseUrl}/chat/completions` conventions. When unset the adapter falls
  // back to its default URL construction.
  modelsUrl?: string;
  chatUrlPath?: string;
}

export interface ProviderConfigRecord {
  id: string;
  providerId: ProviderId;
  label: string;
  credentialRef: string;
  maskedKey: string;
  accountId?: string;
  validationStatus: ValidationStatus;
  lastError?: string;
  dateAdded: string;
  lastValidated?: string;
  lastSuccessfulUse?: string;
  enabled: boolean;
  rateLimitStatus: 'ok' | 'limited' | 'unknown';
  rateLimitResetAt?: string;
  providerReportedQuota?: string;
}

export interface ModelInfo {
  id: string;
  providerId: ProviderId;
  configId: string;
  modelId: string;
  name: string;
  description: string;
  contextWindow: number | null;
  maxOutputTokens: number | null;
  inputModalities: string[];
  outputModalities: string[];
  toolCalling: CapabilityLevel;
  streaming: CapabilityLevel;
  structuredOutput: CapabilityLevel;
  codingCapability: 'general' | 'strong_coding' | 'lightweight' | 'unknown';
  reasoningCapability: 'standard' | 'reasoning' | 'unknown';
  availabilityStatus: 'available' | 'deprecated' | 'unavailable' | 'unknown';
  freeTierEligibility: 'free_tier' | 'paid_only' | 'mixed' | 'unknown';
  rateLimitInfo: string | null;
  lastVerifiedDate: string;
  enabled: boolean;
  favorite: boolean;
}

export type ModelSupportStatus = 'supported' | 'deprecated' | 'unsupported' | 'unknown';

export interface ModelSupportCheck {
  providerId: ProviderId;
  modelId: string;
  // Whether this provider's current model catalogue still lists the model.
  supported: boolean;
  status: ModelSupportStatus;
  // Human-readable note (e.g. "removed from /models on 2026-01", "rate-limited").
  note?: string;
  checkedAt: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  path: string;
  languages: string[];
  frameworks: string[];
  packageManager: string | null;
  testCommand: string | null;
  buildCommand: string | null;
  hasGit: boolean;
  lastOpenedAt: string;
  createdAt: string;
}

export interface WorkspaceInspection {
  path: string;
  name: string;
  languages: string[];
  frameworks: string[];
  packageManager: string | null;
  configFiles: string[];
  testFiles: string[];
  testCommand: string | null;
  buildCommand: string | null;
  devCommand: string | null;
  hasGit: boolean;
  gitBranch: string | null;
  gitDirtyCount: number;
  fileCount: number;
  topLevelEntries: Array<{ name: string; type: 'file' | 'directory' }>;
}

export type SessionStatus = 'idle' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled' | 'interrupted';

export interface SessionRecord {
  id: string;
  title: string;
  projectId: string | null;
  projectPath: string | null;
  originalPrompt: string;
  selectedModelId: string | null;
  selectedProviderId: ProviderId | null;
  status: SessionStatus;
  artifactId: string | null;
  changedFiles: string[];
  verificationStatus: 'pending' | 'passed' | 'failed' | 'not_run';
  totalInputTokens: number;
  totalOutputTokens: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant' | 'tool' | 'research' | 'system' | 'approval';

export interface ToolCallSummary {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'pending' | 'approved' | 'denied' | 'running' | 'completed' | 'failed';
  output?: string;
  error?: string;
  durationMs?: number;
}

export interface MessageRecord {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  modelId?: string;
  providerId?: ProviderId;
  toolCalls?: ToolCallSummary[];
  citations?: Array<{ title: string; url: string; sourceType: string }>;
  inputTokens?: number;
  outputTokens?: number;
  createdAt: string;
}

export type ArtifactKind = 'implementation' | 'planning' | 'research' | 'debugging' | 'refactoring' | 'modification';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ArtifactRecord {
  id: string;
  sessionId: string | null;
  projectPath: string;
  kind: ArtifactKind;
  title: string;
  version: number;
  immutableOriginalPrompt: string;
  requirements: string[];
  acceptanceCriteria: string[];
  workspaceInspectionSummary: string;
  technicalResearchSummary: string;
  implementationDecisions: string[];
  planSteps: string[];
  checklist: ChecklistItem[];
  filesModified: string[];
  testEvidence: string[];
  screenshots: string[];
  unresolvedIssues: string[];
  completionStatus: 'draft' | 'in_progress' | 'verified' | 'blocked';
  createdAt: string;
  updatedAt: string;
}

export interface ResearchFinding {
  id: string;
  projectPath: string;
  topic: string;
  claim: string;
  factType: 'confirmed_fact' | 'recommendation' | 'assumption';
  sourceUrl: string;
  sourceTitle: string;
  sourceType: 'official_docs' | 'github' | 'package_registry' | 'technical_article';
  relevantVersion: string | null;
  confidence: 'verified' | 'provisional' | 'stale';
  dateAccessed: string;
  linkedArtifactId: string | null;
}

export interface UsageRecord {
  id: string;
  sessionId: string | null;
  projectId: string | null;
  providerId: ProviderId;
  configId: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: 'success' | 'error' | 'rate_limited';
  errorMessage: string | null;
  latencyMs: number;
  isEstimated: boolean;
  costUsd?: number;
  createdAt: string;
}

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  command: string;
  cwd: string;
  reason: string;
  expectedEffect: string;
  createdAt: string;
}

export interface VerificationResultRecord {
  id: string;
  sessionId: string | null;
  projectPath: string;
  kind: 'vitest' | 'build' | 'command';
  command: string;
  passed: boolean;
  summary: string;
  output: string;
  consoleErrors: string[];
  screenshots: string[];
  durationMs: number;
  createdAt: string;
}

export interface AppSettings {
  onboardingCompleted: boolean;
  theme: ThemeMode;
  accentColor: AccentColor;
  executionMode: ExecutionMode;
  defaultWorkspacePath: string | null;
  defaultProviderConfigId: string | null;
  defaultModelId: string | null;
  allowPaidFallback: boolean;
  terminalShell: 'powershell' | 'cmd';
  commandTimeoutMs: number;
  maxAgentSteps: number;
  autoCreateCheckpoints: boolean;
  autoSaveResearch: boolean;
  historyRetentionDays: number;
  logLevel: 'info' | 'debug' | 'warn' | 'error';
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  onboardingCompleted: false,
  theme: 'dark',
  accentColor: 'violet',
  executionMode: 'ask_before_command',
  defaultWorkspacePath: null,
  defaultProviderConfigId: null,
  defaultModelId: null,
  allowPaidFallback: false,
  terminalShell: 'powershell',
  commandTimeoutMs: 120_000,
  maxAgentSteps: 25,
  autoCreateCheckpoints: true,
  autoSaveResearch: true,
  historyRetentionDays: 90,
  logLevel: 'info',
};
