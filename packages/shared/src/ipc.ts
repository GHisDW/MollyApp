import type {
  AppSettings,
  ApprovalRequest,
  ArtifactKind,
  ArtifactRecord,
  ExecutionMode,
  ModelInfo,
  ModelSupportCheck,
  ProjectRecord,
  ProviderCatalogEntry,
  ProviderConfigRecord,
  ProviderId,
  ResearchFinding,
  SessionRecord,
  UsageRecord,
  VerificationResultRecord,
  WorkspaceInspection,
  MessageRecord,
} from './types.js';

export interface AddProviderConfigInput {
  providerId: ProviderId;
  label: string;
  apiKey: string;
  accountId?: string;
}

export interface ValidateProviderInput {
  providerId: ProviderId;
  apiKey: string;
  accountId?: string;
}

export interface CheckModelSupportInput {
  providerId: ProviderId;
  modelId: string;
  apiKey: string;
  accountId?: string;
}

export interface ValidationResult {
  valid: boolean;
  status: 'valid' | 'invalid' | 'expired' | 'rate_limited';
  message: string;
  discoveredModelsCount: number;
  providerQuotaInfo?: string;
}

export interface CreateSessionInput {
  title?: string;
  projectPath?: string | null;
  originalPrompt: string;
  modelId?: string | null;
  providerId?: ProviderId | null;
}

export interface RunAgentTurnInput {
  sessionId: string;
  userMessage: string;
  configId?: string;
  modelId?: string;
}

export interface AgentStreamEvent {
  sessionId: string;
  type:
    | 'status'
    | 'token'
    | 'tool_start'
    | 'tool_end'
    | 'approval_required'
    | 'fallback'
    | 'artifact_updated'
    | 'research_added'
    | 'error'
    | 'done';
  payload: Record<string, unknown>;
}

export interface TerminalOutputEvent {
  terminalId: string;
  data: string;
  stream: 'stdout' | 'stderr' | 'system';
}

export interface MollyApi {
  // App & Settings
  getSettings(): Promise<AppSettings>;
  updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getAppInfo(): Promise<{ version: string; platform: string; userDataPath: string }>;
  openExternalUrl(url: string): Promise<void>;

  // Providers & Credentials
  getProviderCatalog(): Promise<ProviderCatalogEntry[]>;
  listProviderConfigs(): Promise<ProviderConfigRecord[]>;
  validateProviderKey(input: ValidateProviderInput): Promise<ValidationResult>;
  saveProviderConfig(input: AddProviderConfigInput): Promise<{ config: ProviderConfigRecord; models: ModelInfo[] }>;
  updateProviderConfig(id: string, patch: { label?: string; enabled?: boolean; apiKey?: string }): Promise<ProviderConfigRecord>;
  deleteProviderConfig(id: string): Promise<void>;
  refreshProviderModels(configId: string): Promise<ModelInfo[]>;
  checkModelSupport(input: CheckModelSupportInput): Promise<ModelSupportCheck>;

  // Models
  listModels(filter?: { providerId?: ProviderId; onlyEnabled?: boolean; search?: string }): Promise<ModelInfo[]>;
  updateModelPreferences(id: string, patch: { enabled?: boolean; favorite?: boolean }): Promise<ModelInfo>;

  // Projects & Workspace
  selectWorkspaceFolder(): Promise<string | null>;
  listProjects(): Promise<ProjectRecord[]>;
  openProject(folderPath: string): Promise<{ project: ProjectRecord; inspection: WorkspaceInspection }>;
  inspectWorkspace(folderPath: string): Promise<WorkspaceInspection>;
  listDirectory(dirPath: string): Promise<Array<{ name: string; path: string; type: 'file' | 'directory' }>>;
  readWorkspaceFile(filePath: string, workspaceRoot: string): Promise<{ content: string; path: string }>;
  writeWorkspaceFile(filePath: string, content: string, workspaceRoot: string): Promise<void>;

  // Git & Checkpoints
  getGitStatus(workspacePath: string): Promise<{ isRepo: boolean; branch: string | null; files: Array<{ path: string; status: string }>; diffSummary: string }>;
  createGitCheckpoint(workspacePath: string, label: string): Promise<{ id: string; message: string }>;

  // Sessions & Messages
  listSessions(filter?: { projectId?: string; status?: string; search?: string; includeArchived?: boolean }): Promise<SessionRecord[]>;
  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  getSession(sessionId: string): Promise<{ session: SessionRecord; messages: MessageRecord[] } | null>;
  updateSession(sessionId: string, patch: { title?: string; archived?: boolean; selectedModelId?: string; selectedProviderId?: ProviderId }): Promise<SessionRecord>;
  deleteSession(sessionId: string): Promise<void>;

  // Agent Execution
  runAgentTurn(input: RunAgentTurnInput): Promise<void>;
  cancelAgentRun(sessionId: string): Promise<void>;
  resolveApproval(approvalId: string, decision: 'approve' | 'deny'): Promise<void>;
  getPendingApprovals(sessionId?: string): Promise<ApprovalRequest[]>;
  setExecutionMode(mode: ExecutionMode): Promise<AppSettings>;
  onAgentEvent(callback: (event: AgentStreamEvent) => void): () => void;

  // Artifacts & Research
  listArtifacts(projectPath?: string): Promise<ArtifactRecord[]>;
  createArtifact(input: { sessionId?: string; projectPath: string; kind: ArtifactKind; title: string; originalPrompt: string }): Promise<ArtifactRecord>;
  updateArtifact(id: string, patch: Partial<ArtifactRecord>): Promise<ArtifactRecord>;
  listResearchFindings(projectPath?: string): Promise<ResearchFinding[]>;
  addResearchFinding(finding: Omit<ResearchFinding, 'id' | 'dateAccessed'>): Promise<ResearchFinding>;

  // Usage & Verification
  listUsageRecords(filter?: { providerId?: ProviderId; sessionId?: string; limit?: number }): Promise<UsageRecord[]>;
  getUsageSummary(): Promise<{
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalErrors: number;
    rateLimitEvents: number;
    byProvider: Record<string, { requests: number; tokens: number; errors: number }>;
  }>;
  runVerification(input: { projectPath: string; sessionId?: string; kind: 'vitest' | 'build' | 'command'; command?: string }): Promise<VerificationResultRecord>;
  listVerificationResults(projectPath?: string): Promise<VerificationResultRecord[]>;

  // Terminal
  spawnTerminal(cwd: string): Promise<string>;
  sendTerminalInput(terminalId: string, command: string): Promise<void>;
  killTerminal(terminalId: string): Promise<void>;
  onTerminalOutput(callback: (event: TerminalOutputEvent) => void): () => void;
}
