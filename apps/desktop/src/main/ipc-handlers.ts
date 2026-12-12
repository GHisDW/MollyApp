import crypto from 'node:crypto';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type { MollyDatabase } from '@molly/database';
import { checkModelSupport, getProviderAdapter, maskApiKey, PROVIDER_CATALOG } from '@molly/provider-registry';
import type { ModelRouter } from '@molly/model-router';
import type { SessionManager } from '@molly/session-manager';
import type { ArtifactEngine } from '@molly/artifact-engine';
import type { ResearchEngine } from '@molly/research-engine';
import type { UsageTracker } from '@molly/usage-tracker';
import type { ApprovalGate } from '@molly/tool-engine';
import type { VerificationEngine } from '@molly/verification-engine';
import type { AgentCore } from '@molly/agent-core';
import {
  createGitCheckpoint,
  getGitStatus,
  inspectWorkspace,
  listDirectoryEntries,
  readSafeFile,
  writeSafeFile,
} from '@molly/workspace-engine';
import type {
  AddProviderConfigInput,
  AppSettings,
  ArtifactKind,
  ArtifactRecord,
  CheckModelSupportInput,
  CreateSessionInput,
  ExecutionMode,
  ModelSupportCheck,
  ProviderId,
  ResearchFinding,
  RunAgentTurnInput,
  ValidateProviderInput,
} from '@molly/shared';
import type { OsCredentialStore } from './credential-store.js';
import type { TerminalManager } from './terminal-manager.js';

export interface MainServices {
  db: MollyDatabase;
  credStore: OsCredentialStore;
  router: ModelRouter;
  sessions: SessionManager;
  artifacts: ArtifactEngine;
  research: ResearchEngine;
  usage: UsageTracker;
  approvalGate: ApprovalGate;
  verification: VerificationEngine;
  agent: AgentCore;
  terminal: TerminalManager;
}

export function registerIpcHandlers(services: MainServices, getWindow: () => BrowserWindow | null): void {
  // App & Settings
  ipcMain.handle('molly:getSettings', () => services.db.getSettings());
  ipcMain.handle('molly:updateSettings', (_e, patch: Partial<AppSettings>) => services.db.updateSettings(patch));
  ipcMain.handle('molly:getAppInfo', () => ({
    version: app.getVersion(),
    platform: process.platform,
    userDataPath: app.getPath('userData'),
  }));
  ipcMain.handle('molly:openExternalUrl', async (_e, url: string) => {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('Only HTTP/HTTPS external URLs are allowed.');
    }
    await shell.openExternal(url);
  });

  // Providers & Credentials
  ipcMain.handle('molly:getProviderCatalog', () => PROVIDER_CATALOG);
  ipcMain.handle('molly:listProviderConfigs', () => services.db.listProviderConfigs());

  ipcMain.handle('molly:validateProviderKey', async (_e, input: ValidateProviderInput) => {
    const adapter = getProviderAdapter(input.providerId);
    const { validation } = await adapter.validateAndDiscover(
      { apiKey: input.apiKey, accountId: input.accountId },
      'temp-validation',
    );
    return validation;
  });

  ipcMain.handle('molly:saveProviderConfig', async (_e, input: AddProviderConfigInput) => {
    const apiKey = input.apiKey.trim();
    const accountId = input.accountId?.trim() || undefined;
    const now = new Date().toISOString();

    // Re-validate and update in place when identical credentials are saved again,
    // instead of creating duplicate provider configurations.
    for (const existing of services.db.listProviderConfigs()) {
      if (existing.providerId !== input.providerId) continue;
      const stored = await services.credStore.getCredentials(existing.credentialRef).catch(() => null);
      if (!stored || stored.apiKey.trim() !== apiKey || (stored.accountId ?? undefined) !== accountId) continue;

      const adapter = getProviderAdapter(input.providerId);
      const { validation, models } = await adapter.validateAndDiscover({ apiKey, accountId }, existing.id);
      const config = services.db.saveProviderConfig({
        ...existing,
        label: input.label.trim() || existing.label,
        maskedKey: maskApiKey(apiKey),
        accountId,
        validationStatus: validation.status,
        lastError: validation.valid ? undefined : validation.message,
        lastValidated: now,
        enabled: true,
        rateLimitStatus: validation.status === 'rate_limited' ? 'limited' : 'ok',
        providerReportedQuota: validation.providerQuotaInfo,
      });
      services.db.replaceModelsForConfig(existing.id, models);
      return { config, models };
    }

    const id = crypto.randomUUID();
    const credentialRef = `cred_${id}`;
    const adapter = getProviderAdapter(input.providerId);
    const { validation, models } = await adapter.validateAndDiscover({ apiKey, accountId }, id);

    await services.credStore.setCredentials(credentialRef, { apiKey, accountId });

    const config = services.db.saveProviderConfig({
      id,
      providerId: input.providerId,
      label: input.label.trim() || `${input.providerId} Key`,
      credentialRef,
      maskedKey: maskApiKey(apiKey),
      accountId,
      validationStatus: validation.status,
      lastError: validation.valid ? undefined : validation.message,
      dateAdded: now,
      lastValidated: now,
      enabled: true,
      rateLimitStatus: validation.status === 'rate_limited' ? 'limited' : 'ok',
      providerReportedQuota: validation.providerQuotaInfo,
    });

    services.db.replaceModelsForConfig(id, models);
    return { config, models };
  });

  ipcMain.handle(
    'molly:updateProviderConfig',
    async (_e, id: string, patch: { label?: string; enabled?: boolean; apiKey?: string }) => {
      const existing = services.db.getProviderConfig(id);
      if (!existing) throw new Error(`Provider config not found: ${id}`);

      let maskedKey = existing.maskedKey;
      if (patch.apiKey && patch.apiKey.trim()) {
        await services.credStore.setCredentials(existing.credentialRef, {
          apiKey: patch.apiKey,
          accountId: existing.accountId,
        });
        maskedKey = maskApiKey(patch.apiKey);
      }

      return services.db.saveProviderConfig({
        ...existing,
        label: patch.label ?? existing.label,
        enabled: patch.enabled ?? existing.enabled,
        maskedKey,
      });
    },
  );

  ipcMain.handle('molly:deleteProviderConfig', async (_e, id: string) => {
    const existing = services.db.getProviderConfig(id);
    if (existing) {
      await services.credStore.deleteCredentials(existing.credentialRef);
      services.db.deleteProviderConfig(id);
    }
  });

  ipcMain.handle('molly:refreshProviderModels', async (_e, configId: string) => {
    const config = services.db.getProviderConfig(configId);
    if (!config) throw new Error(`Provider config not found: ${configId}`);
    const creds = await services.credStore.getCredentials(config.credentialRef);
    if (!creds) throw new Error('Stored credentials not found.');
    const adapter = getProviderAdapter(config.providerId);
    const { validation, models } = await adapter.validateAndDiscover(creds, config.id);

    services.db.saveProviderConfig({
      ...config,
      validationStatus: validation.status,
      lastError: validation.valid ? undefined : validation.message,
      lastValidated: new Date().toISOString(),
      rateLimitStatus: validation.status === 'rate_limited' ? 'limited' : 'ok',
      providerReportedQuota: validation.providerQuotaInfo,
    });

    if (models.length > 0) {
      services.db.replaceModelsForConfig(config.id, models);
    }
    return services.db.listModels().filter((m) => m.configId === config.id);
  });

  ipcMain.handle(
    'molly:checkModelSupport',
    async (_e, input: CheckModelSupportInput): Promise<ModelSupportCheck> => {
      return checkModelSupport(input.providerId, input.modelId, {
        apiKey: input.apiKey,
        accountId: input.accountId,
      });
    },
  );

  // Models
  ipcMain.handle('molly:listModels', (_e, filter?: { providerId?: ProviderId; onlyEnabled?: boolean; search?: string }) =>
    services.db.listModels(filter),
  );
  ipcMain.handle('molly:updateModelPreferences', (_e, id: string, patch: { enabled?: boolean; favorite?: boolean }) =>
    services.db.updateModelPreferences(id, patch),
  );

  // Projects & Workspace
  ipcMain.handle('molly:selectWorkspaceFolder', async () => {
    const win = getWindow();
    const res = win
      ? await dialog.showOpenDialog(win, {
          properties: ['openDirectory', 'createDirectory'],
          title: 'Select Project Workspace Folder',
        })
      : await dialog.showOpenDialog({
          properties: ['openDirectory', 'createDirectory'],
          title: 'Select Project Workspace Folder',
        });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0]!;
  });

  ipcMain.handle('molly:listProjects', () => services.db.listProjects());

  ipcMain.handle('molly:openProject', async (_e, folderPath: string) => {
    const inspection = await inspectWorkspace(folderPath);
    const now = new Date().toISOString();
    const project = services.db.upsertProject({
      id: crypto.randomUUID(),
      name: path.basename(inspection.path),
      path: inspection.path,
      languages: inspection.languages,
      frameworks: inspection.frameworks,
      packageManager: inspection.packageManager,
      testCommand: inspection.testCommand,
      buildCommand: inspection.buildCommand,
      hasGit: inspection.hasGit,
      lastOpenedAt: now,
      createdAt: now,
    });
    services.db.updateSettings({ defaultWorkspacePath: project.path });
    return { project, inspection };
  });

  ipcMain.handle('molly:inspectWorkspace', (_e, folderPath: string) => inspectWorkspace(folderPath));
  ipcMain.handle('molly:listDirectory', (_e, dirPath: string) => listDirectoryEntries(dirPath));
  ipcMain.handle('molly:readWorkspaceFile', async (_e, filePath: string, workspaceRoot: string) => {
    const content = await readSafeFile(filePath, workspaceRoot);
    return { content, path: filePath };
  });
  ipcMain.handle('molly:writeWorkspaceFile', (_e, filePath: string, content: string, workspaceRoot: string) =>
    writeSafeFile(filePath, content, workspaceRoot),
  );

  // Git
  ipcMain.handle('molly:getGitStatus', (_e, workspacePath: string) => getGitStatus(workspacePath));
  ipcMain.handle('molly:createGitCheckpoint', (_e, workspacePath: string, label: string) =>
    createGitCheckpoint(workspacePath, label),
  );

  // Sessions
  ipcMain.handle(
    'molly:listSessions',
    (_e, filter?: { projectId?: string; status?: string; search?: string; includeArchived?: boolean }) =>
      services.sessions.listSessions(filter),
  );
  ipcMain.handle('molly:createSession', (_e, input: CreateSessionInput) => {
    const projects = services.db.listProjects();
    const proj = input.projectPath ? projects.find((p) => p.path === input.projectPath) : undefined;
    return services.sessions.createSession({ ...input, projectId: proj?.id ?? null });
  });
  ipcMain.handle('molly:getSession', (_e, sessionId: string) => services.sessions.getSessionWithMessages(sessionId));
  ipcMain.handle(
    'molly:updateSession',
    (
      _e,
      sessionId: string,
      patch: { title?: string; archived?: boolean; selectedModelId?: string; selectedProviderId?: ProviderId },
    ) => services.sessions.updateSession(sessionId, patch),
  );
  ipcMain.handle('molly:deleteSession', (_e, sessionId: string) => services.sessions.deleteSession(sessionId));

  // Agent Execution
  ipcMain.handle('molly:runAgentTurn', async (_e, input: RunAgentTurnInput) => {
    await services.agent.runTurn(input);
  });
  ipcMain.handle('molly:cancelAgentRun', (_e, sessionId: string) => services.agent.cancel(sessionId));
  ipcMain.handle('molly:resolveApproval', (_e, approvalId: string, decision: 'approve' | 'deny') => {
    services.approvalGate.resolveApproval(approvalId, decision);
  });
  ipcMain.handle('molly:getPendingApprovals', (_e, sessionId?: string) => services.approvalGate.listPending(sessionId));
  ipcMain.handle('molly:setExecutionMode', (_e, mode: ExecutionMode) =>
    services.db.updateSettings({ executionMode: mode }),
  );

  // Artifacts & Research
  ipcMain.handle('molly:listArtifacts', (_e, projectPath?: string) => services.artifacts.list(projectPath));
  ipcMain.handle(
    'molly:createArtifact',
    (_e, input: { sessionId?: string; projectPath: string; kind: ArtifactKind; title: string; originalPrompt: string }) =>
      services.artifacts.create(input),
  );
  ipcMain.handle('molly:updateArtifact', (_e, id: string, patch: Partial<ArtifactRecord>) =>
    services.artifacts.update(id, patch),
  );
  ipcMain.handle('molly:listResearchFindings', (_e, projectPath?: string) => services.research.listFindings(projectPath));
  ipcMain.handle('molly:addResearchFinding', (_e, finding: Omit<ResearchFinding, 'id' | 'dateAccessed'>) =>
    services.research.addFinding(finding),
  );

  // Usage & Verification
  ipcMain.handle('molly:listUsageRecords', (_e, filter?: { providerId?: ProviderId; sessionId?: string; limit?: number }) =>
    services.usage.list(filter),
  );
  ipcMain.handle('molly:getUsageSummary', () => services.usage.getSummary());
  ipcMain.handle(
    'molly:runVerification',
    (_e, input: { projectPath: string; sessionId?: string; kind: 'vitest' | 'build' | 'command'; command?: string }) =>
      services.verification.runVerification(input),
  );
  ipcMain.handle('molly:listVerificationResults', (_e, projectPath?: string) =>
    services.verification.listResults(projectPath),
  );

  // Terminal
  ipcMain.handle('molly:spawnTerminal', (_e, cwd: string) => {
    const settings = services.db.getSettings();
    return services.terminal.spawn(cwd || app.getPath('home'), settings.terminalShell);
  });
  ipcMain.handle('molly:sendTerminalInput', (_e, terminalId: string, command: string) =>
    services.terminal.sendInput(terminalId, command),
  );
  ipcMain.handle('molly:killTerminal', (_e, terminalId: string) => services.terminal.kill(terminalId));
}
