import type { MollyDatabase } from '@molly/database';
import { getProviderAdapter, type ChatMessage, type ProviderCredentials } from '@molly/provider-registry';
import type { ModelRouter } from '@molly/model-router';
import type { SessionManager } from '@molly/session-manager';
import type { ArtifactEngine } from '@molly/artifact-engine';
import type { ResearchEngine } from '@molly/research-engine';
import { AGENT_TOOL_DEFINITIONS, ApprovalGate, executeAgentTool } from '@molly/tool-engine';
import type { UsageTracker } from '@molly/usage-tracker';
import type { AgentStreamEvent, ToolCallSummary } from '@molly/shared';

export interface AgentCoreDeps {
  db: MollyDatabase;
  router: ModelRouter;
  sessions: SessionManager;
  artifacts: ArtifactEngine;
  research: ResearchEngine;
  usage: UsageTracker;
  approvalGate: ApprovalGate;
  getCredentials: (credentialRef: string) => Promise<ProviderCredentials | null>;
  emitEvent: (event: AgentStreamEvent) => void;
  fetchImpl?: typeof fetch;
}

const SYSTEM_PROMPT = `You are Molly, a production desktop AI coding agent.
Your workflow:
1. Inspect the workspace before making assumptions.
2. Research unfamiliar technologies if needed and record verified findings.
3. Plan clearly, create checkpoints before major changes, edit files cleanly, run commands/tests, and verify results.
4. Never claim a command or test succeeded without running it and observing the output.
5. Keep responses concise, structured, and focused on decisions, evidence, and next actions.`;

export class AgentCore {
  private readonly activeControllers = new Map<string, AbortController>();

  constructor(private readonly deps: AgentCoreDeps) {}

  public cancel(sessionId: string): void {
    const ctrl = this.activeControllers.get(sessionId);
    if (ctrl) {
      ctrl.abort();
      this.activeControllers.delete(sessionId);
    }
    this.deps.approvalGate.denyAllForSession(sessionId);
    this.deps.sessions.updateSession(sessionId, { status: 'cancelled' });
    this.deps.emitEvent({ sessionId, type: 'status', payload: { status: 'cancelled' } });
  }

  public async runTurn(input: {
    sessionId: string;
    userMessage: string;
    configId?: string;
    modelId?: string;
  }): Promise<void> {
    const data = this.deps.sessions.getSessionWithMessages(input.sessionId);
    if (!data) throw new Error(`Session not found: ${input.sessionId}`);
    const { session, messages } = data;
    const settings = this.deps.db.getSettings();

    const controller = new AbortController();
    this.activeControllers.set(session.id, controller);

    // Append user message
    this.deps.sessions.appendMessage({
      sessionId: session.id,
      role: 'user',
      content: input.userMessage,
    });
    this.deps.sessions.updateSession(session.id, { status: 'running' });
    this.deps.emitEvent({ sessionId: session.id, type: 'status', payload: { status: 'running' } });

    // Ensure an artifact exists for this session if a workspace is open
    let artifactId = session.artifactId;
    if (!artifactId && session.projectPath) {
      const artifact = await this.deps.artifacts.create({
        sessionId: session.id,
        projectPath: session.projectPath,
        kind: 'implementation',
        title: session.title,
        originalPrompt: session.originalPrompt || input.userMessage,
      });
      artifactId = artifact.id;
      this.deps.sessions.updateSession(session.id, { artifactId });
      this.deps.emitEvent({ sessionId: session.id, type: 'artifact_updated', payload: { artifact } });
    }

    const changedFiles = new Set<string>(session.changedFiles);

    try {
      const maxSteps = settings.maxAgentSteps || 15;
      const history: ChatMessage[] = [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages
          .filter((m) => m.role === 'user' || m.role === 'assistant')
          .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
        { role: 'user', content: input.userMessage },
      ];

      for (let step = 0; step < maxSteps; step++) {
        if (controller.signal.aborted) break;

        const allModels = this.deps.db.listModels({ onlyEnabled: true });
        const allConfigs = this.deps.db.listProviderConfigs();
        const estimatedContextTokens = Math.ceil(
          history.reduce((n, m) => n + m.content.length, 0) / 4,
        );
        const route = this.deps.router.selectModel(allModels, allConfigs, {
          preferredModelId: input.modelId ?? session.selectedModelId ?? settings.defaultModelId,
          preferredConfigId: input.configId ?? settings.defaultProviderConfigId,
          requiresTools: Boolean(session.projectPath),
          requiresCoding: true,
          estimatedContextTokens,
          allowPaidFallback: settings.allowPaidFallback,
        });

        if (!route) {
          throw new Error(
            'No eligible AI model is available. Configure and validate a provider API key in Providers & Models.',
          );
        }

        if (route.isFallback && route.fallbackReason) {
          this.deps.sessions.appendMessage({
            sessionId: session.id,
            role: 'system',
            content: route.fallbackReason,
          });
          this.deps.emitEvent({
            sessionId: session.id,
            type: 'fallback',
            payload: { reason: route.fallbackReason, modelId: route.model.modelId, providerId: route.model.providerId },
          });
        }

        const creds = await this.deps.getCredentials(route.config.credentialRef);
        if (!creds) {
          throw new Error(`Missing OS-stored credentials for provider configuration "${route.config.label}".`);
        }

        const adapter = getProviderAdapter(route.model.providerId);
        const startTime = Date.now();
        let response;
        try {
          response = await adapter.chatComplete(
            creds,
            {
              modelId: route.model.modelId,
              messages: history,
              tools: session.projectPath ? AGENT_TOOL_DEFINITIONS : undefined,
              maxTokens: route.model.maxOutputTokens
                ? Math.min(route.model.maxOutputTokens, 32_768)
                : 16_384,
              signal: controller.signal,
              onToken: (text) => {
                this.deps.emitEvent({ sessionId: session.id, type: 'token', payload: { text } });
              },
            },
            this.deps.fetchImpl,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const isRateLimit = /429|rate limit/i.test(msg);
          this.deps.usage.record({
            sessionId: session.id,
            projectId: session.projectId,
            providerId: route.model.providerId,
            configId: route.config.id,
            modelId: route.model.modelId,
            inputTokens: 0,
            outputTokens: 0,
            status: isRateLimit ? 'rate_limited' : 'error',
            errorMessage: msg,
            latencyMs: Date.now() - startTime,
            isEstimated: true,
          });

          if (isRateLimit) {
            this.deps.router.markRateLimited(route.config.id, 60_000);
            this.deps.db.saveProviderConfig({
              ...route.config,
              rateLimitStatus: 'limited',
              rateLimitResetAt: new Date(Date.now() + 60_000).toISOString(),
            });
            continue;
          }
          throw err;
        }

        // Record successful usage
        this.deps.usage.record({
          sessionId: session.id,
          projectId: session.projectId,
          providerId: route.model.providerId,
          configId: route.config.id,
          modelId: route.model.modelId,
          inputTokens: response.inputTokens,
          outputTokens: response.outputTokens,
          status: 'success',
          errorMessage: null,
          latencyMs: Date.now() - startTime,
          isEstimated: response.isEstimatedTokens,
        });

        this.deps.db.saveProviderConfig({
          ...route.config,
          lastSuccessfulUse: new Date().toISOString(),
          rateLimitStatus: 'ok',
        });

        const updatedSession = this.deps.sessions.updateSession(session.id, {
          totalInputTokens: (this.deps.db.getSession(session.id)?.totalInputTokens ?? 0) + response.inputTokens,
          totalOutputTokens: (this.deps.db.getSession(session.id)?.totalOutputTokens ?? 0) + response.outputTokens,
          selectedModelId: route.model.id,
          selectedProviderId: route.model.providerId,
        });

        if (response.toolCalls.length === 0 || !session.projectPath) {
          this.deps.sessions.appendMessage({
            sessionId: session.id,
            role: 'assistant',
            content: response.content || '(No response text returned)',
            modelId: route.model.modelId,
            providerId: route.model.providerId,
            inputTokens: response.inputTokens,
            outputTokens: response.outputTokens,
          });
          break;
        }

        // Execute tool calls
        history.push({
          role: 'assistant',
          content: response.content,
          toolCalls: response.toolCalls.map((tc) => ({
            id: tc.id,
            name: tc.name,
            argumentsJson: JSON.stringify(tc.arguments),
          })),
        });

        const toolSummaries: ToolCallSummary[] = [];
        for (const tc of response.toolCalls) {
          if (controller.signal.aborted) break;
          this.deps.emitEvent({
            sessionId: session.id,
            type: 'tool_start',
            payload: { id: tc.id, toolName: tc.name, args: tc.arguments },
          });
          const tcStart = Date.now();
          try {
            const output = await executeAgentTool(tc.name, tc.arguments, {
              sessionId: session.id,
              workspaceRoot: session.projectPath,
              executionMode: settings.executionMode,
              shell: settings.terminalShell,
              timeoutMs: settings.commandTimeoutMs,
              artifactId,
              approvalGate: this.deps.approvalGate,
              artifactEngine: this.deps.artifacts,
              researchEngine: this.deps.research,
              signal: controller.signal,
              onApprovalRequired: (req) => {
                this.deps.sessions.updateSession(session.id, { status: 'awaiting_approval' });
                this.deps.emitEvent({ sessionId: session.id, type: 'approval_required', payload: { request: req } });
              },
              onFileModified: (fp) => {
                changedFiles.add(fp);
              },
            });

            const summary: ToolCallSummary = {
              id: tc.id,
              toolName: tc.name,
              args: tc.arguments,
              status: 'completed',
              output: output.slice(0, 4000),
              durationMs: Date.now() - tcStart,
            };
            toolSummaries.push(summary);
            history.push({ role: 'tool', toolCallId: tc.id, toolName: tc.name, content: output });
            this.deps.emitEvent({ sessionId: session.id, type: 'tool_end', payload: { summary } });
          } catch (toolErr) {
            const errMsg = toolErr instanceof Error ? toolErr.message : String(toolErr);
            const summary: ToolCallSummary = {
              id: tc.id,
              toolName: tc.name,
              args: tc.arguments,
              status: 'failed',
              error: errMsg,
              durationMs: Date.now() - tcStart,
            };
            toolSummaries.push(summary);
            history.push({ role: 'tool', toolCallId: tc.id, toolName: tc.name, content: `Tool error: ${errMsg}` });
            this.deps.emitEvent({ sessionId: session.id, type: 'tool_end', payload: { summary } });
          }
        }

        this.deps.sessions.appendMessage({
          sessionId: session.id,
          role: 'tool',
          content: response.content || `Executed ${toolSummaries.length} tool(s).`,
          toolCalls: toolSummaries,
          modelId: route.model.modelId,
          providerId: route.model.providerId,
        });

        void updatedSession;
      }

      if (!controller.signal.aborted) {
        this.deps.sessions.updateSession(session.id, {
          status: 'completed',
          changedFiles: Array.from(changedFiles),
        });
        if (artifactId && changedFiles.size > 0) {
          await this.deps.artifacts.update(artifactId, { filesModified: Array.from(changedFiles) });
        }
        this.deps.emitEvent({ sessionId: session.id, type: 'done', payload: { status: 'completed' } });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.deps.sessions.updateSession(session.id, { status: 'failed' });
      this.deps.sessions.appendMessage({
        sessionId: session.id,
        role: 'system',
        content: `Error: ${msg}`,
      });
      this.deps.emitEvent({ sessionId: session.id, type: 'error', payload: { message: msg } });
    } finally {
      this.activeControllers.delete(session.id);
    }
  }
}
