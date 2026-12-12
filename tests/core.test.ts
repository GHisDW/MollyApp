import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { MollyDatabase } from '../packages/database/src/index.js';
import { getProviderAdapter, maskApiKey } from '../packages/provider-registry/src/index.js';
import { ModelRouter } from '../packages/model-router/src/index.js';
import { UsageTracker } from '../packages/usage-tracker/src/index.js';
import { SessionManager } from '../packages/session-manager/src/index.js';
import { ArtifactEngine } from '../packages/artifact-engine/src/index.js';
import { ResearchEngine } from '../packages/research-engine/src/index.js';
import {
  createGitCheckpoint,
  inspectWorkspace,
  readSafeFile,
  resolveSafeWorkspacePath,
  writeSafeFile,
} from '../packages/workspace-engine/src/index.js';
import { ApprovalGate, executeAgentTool, isDangerousCommand } from '../packages/tool-engine/src/index.js';
import { AgentCore } from '../packages/agent-core/src/index.js';
import type { ModelInfo, ProviderConfigRecord } from '../packages/shared/src/index.js';

const execFileAsync = promisify(execFile);

const tempDirs: string[] = [];
async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'molly-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('Molly Core Subsystems', () => {
  it('masks API keys safely without exposing secrets', () => {
    expect(maskApiKey('AIzaSyD1234567890abcd')).toBe('AIza••••abcd');
    expect(maskApiKey('short')).toBe('••••••••');
  });

  it('validates & discovers models via mocked Gemini and OpenAI-compatible adapters', async () => {
    const gemini = getProviderAdapter('google-gemini');
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash',
              displayName: 'Gemini 2.5 Flash',
              inputTokenLimit: 1048576,
              outputTokenLimit: 65536,
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    const gRes = await gemini.validateAndDiscover({ apiKey: 'AIzaTestKey12345' }, 'cfg-1', mockFetch);
    expect(gRes.validation.valid).toBe(true);
    expect(gRes.models).toHaveLength(1);
    expect(gRes.models[0]?.modelId).toBe('gemini-2.5-flash');

    const groq = getProviderAdapter('groq');
    const groqFetch: typeof fetch = async () => new Response('Unauthorized', { status: 401 });
    const badRes = await groq.validateAndDiscover({ apiKey: 'gsk_bad' }, 'cfg-2', groqFetch);
    expect(badRes.validation.valid).toBe(false);
    expect(badRes.validation.status).toBe('invalid');
  });

  it('routes models without silently falling back to paid_only and respects rate-limit cooldown', () => {
    const router = new ModelRouter();
    const configs: ProviderConfigRecord[] = [
      {
        id: 'cfg-free',
        providerId: 'groq',
        label: 'Free Groq',
        credentialRef: 'ref-1',
        maskedKey: 'gsk_••••1234',
        validationStatus: 'valid',
        dateAdded: new Date().toISOString(),
        enabled: true,
        rateLimitStatus: 'ok',
      },
      {
        id: 'cfg-paid',
        providerId: 'openrouter',
        label: 'Paid OR',
        credentialRef: 'ref-2',
        maskedKey: 'sk-o••••5678',
        validationStatus: 'valid',
        dateAdded: new Date().toISOString(),
        enabled: true,
        rateLimitStatus: 'ok',
      },
    ];
    const models: ModelInfo[] = [
      {
        id: 'm-free',
        providerId: 'groq',
        configId: 'cfg-free',
        modelId: 'llama-3.3-70b-versatile',
        name: 'Llama 3.3 70B',
        description: '',
        contextWindow: 128000,
        maxOutputTokens: 8192,
        inputModalities: ['text'],
        outputModalities: ['text'],
        toolCalling: 'verified',
        streaming: 'verified',
        structuredOutput: 'unknown',
        codingCapability: 'strong_coding',
        reasoningCapability: 'standard',
        availabilityStatus: 'available',
        freeTierEligibility: 'free_tier',
        rateLimitInfo: null,
        lastVerifiedDate: new Date().toISOString(),
        enabled: true,
        favorite: false,
      },
      {
        id: 'm-paid',
        providerId: 'openrouter',
        configId: 'cfg-paid',
        modelId: 'anthropic/claude-sonnet',
        name: 'Claude Sonnet',
        description: '',
        contextWindow: 200000,
        maxOutputTokens: 8192,
        inputModalities: ['text'],
        outputModalities: ['text'],
        toolCalling: 'verified',
        streaming: 'verified',
        structuredOutput: 'verified',
        codingCapability: 'strong_coding',
        reasoningCapability: 'reasoning',
        availabilityStatus: 'available',
        freeTierEligibility: 'paid_only',
        rateLimitInfo: null,
        lastVerifiedDate: new Date().toISOString(),
        enabled: true,
        favorite: true,
      },
    ];

    // Should select free model when allowPaidFallback is false and preferred is not set
    const pick1 = router.selectModel(models, configs, {
      requiresTools: true,
      requiresCoding: true,
      allowPaidFallback: false,
    });
    expect(pick1?.model.id).toBe('m-free');

    // Cooldown cfg-free -> must return null instead of silently routing to paid_only!
    router.markRateLimited('cfg-free', 60_000);
    const pick2 = router.selectModel(models, configs, {
      requiresTools: true,
      requiresCoding: true,
      allowPaidFallback: false,
    });
    expect(pick2).toBeNull();

    // When allowPaidFallback is true, it can route to paid_only
    const pick3 = router.selectModel(models, configs, {
      requiresTools: true,
      requiresCoding: true,
      allowPaidFallback: true,
    });
    expect(pick3?.model.id).toBe('m-paid');
  });

  it('persists sessions, usage, artifacts (immutable prompt), and research findings in SQLite & .molly/', async () => {
    const dir = await makeTempDir();
    const db = new MollyDatabase(':memory:');
    const sessions = new SessionManager(db);
    const usage = new UsageTracker(db);
    const artifacts = new ArtifactEngine(db);
    const research = new ResearchEngine(db);

    const session = sessions.createSession({
      projectPath: dir,
      originalPrompt: 'Build a calculator CLI',
    });
    sessions.updateSession(session.id, { status: 'running' });
    expect(sessions.recoverInterruptedSessions()).toBe(1);
    expect(sessions.getSessionWithMessages(session.id)?.session.status).toBe('interrupted');

    usage.record({
      sessionId: session.id,
      projectId: null,
      providerId: 'groq',
      configId: 'cfg-1',
      modelId: 'llama-3.3-70b-versatile',
      inputTokens: 120,
      outputTokens: 45,
      status: 'success',
      errorMessage: null,
      latencyMs: 210,
      isEstimated: false,
    });
    expect(usage.getSummary().totalRequests).toBe(1);
    expect(usage.getSummary().totalInputTokens).toBe(120);

    const art = await artifacts.create({
      sessionId: session.id,
      projectPath: dir,
      kind: 'implementation',
      title: 'Calculator Plan',
      originalPrompt: 'Build a calculator CLI',
    });
    const updatedArt = await artifacts.update(art.id, {
      immutableOriginalPrompt: 'TAMPERED',
      completionStatus: 'verified',
    } as never);
    expect(updatedArt.immutableOriginalPrompt).toBe('Build a calculator CLI');
    expect(updatedArt.version).toBe(2);

    await research.addFinding({
      projectPath: dir,
      topic: 'Node SQLite',
      claim: 'node:sqlite DatabaseSync is built into Node 22+',
      factType: 'confirmed_fact',
      sourceUrl: 'https://nodejs.org/api/sqlite.html',
      sourceTitle: 'Node.js SQLite Docs',
      sourceType: 'official_docs',
      relevantVersion: '24.x',
      confidence: 'verified',
      linkedArtifactId: art.id,
    });

    const md = await fs.readFile(path.join(dir, '.molly', 'research', 'node-sqlite.md'), 'utf8');
    expect(md).toContain('DatabaseSync');
    db.close();
  });

  it('enforces workspace boundaries, dangerous command blocking, approval gate, and git checkpoints', async () => {
    const dir = await makeTempDir();
    expect(() => resolveSafeWorkspacePath(dir, '../../etc/passwd')).toThrow(/Security boundary violation/);

    await writeSafeFile('src/hello.ts', 'export const x = 1;', dir);
    expect(await readSafeFile('src/hello.ts', dir)).toBe('export const x = 1;');

    const insp = await inspectWorkspace(dir);
    expect(insp.languages).toContain('TypeScript');

    expect(isDangerousCommand('rm -rf /')).not.toBeNull();
    expect(isDangerousCommand('npm test')).toBeNull();

    // Git checkpoint test
    await execFileAsync('git', ['init'], { cwd: dir });
    await execFileAsync('git', ['config', 'user.email', 'test@molly.dev'], { cwd: dir });
    await execFileAsync('git', ['config', 'user.name', 'Molly Test'], { cwd: dir });
    await execFileAsync('git', ['add', '.'], { cwd: dir });
    await execFileAsync('git', ['commit', '-m', 'init'], { cwd: dir });
    await writeSafeFile('src/hello.ts', 'export const x = 2;', dir);
    const cp = await createGitCheckpoint(dir, 'before-edit');
    expect(cp.id).toContain('molly-checkpoint-');

    // Approval gate deny test
    const db = new MollyDatabase(':memory:');
    const gate = new ApprovalGate();
    const toolPromise = executeAgentTool(
      'run_command',
      { command: 'echo hello', reason: 'test', expectedEffect: 'prints hello' },
      {
        sessionId: 's1',
        workspaceRoot: dir,
        executionMode: 'ask_before_command',
        shell: 'powershell',
        timeoutMs: 10_000,
        approvalGate: gate,
        artifactEngine: new ArtifactEngine(db),
        researchEngine: new ResearchEngine(db),
        onApprovalRequired: (req) => {
          setTimeout(() => gate.resolveApproval(req.id, 'deny'), 10);
        },
      },
    );
    await expect(toolPromise).resolves.toContain('Command denied by user');
    db.close();
  });

  it('runs a full AgentCore tool-using turn with mocked provider and records results', async () => {
    const dir = await makeTempDir();
    const db = new MollyDatabase(':memory:');
    const sessions = new SessionManager(db);
    const artifacts = new ArtifactEngine(db);
    const research = new ResearchEngine(db);
    const usage = new UsageTracker(db);
    const router = new ModelRouter();
    const approvalGate = new ApprovalGate();

    db.saveProviderConfig({
      id: 'cfg-1',
      providerId: 'groq',
      label: 'Mock Groq',
      credentialRef: 'cred-1',
      maskedKey: 'gsk_••••test',
      validationStatus: 'valid',
      dateAdded: new Date().toISOString(),
      enabled: true,
      rateLimitStatus: 'ok',
    });
    db.replaceModelsForConfig('cfg-1', [
      {
        id: 'cfg-1::llama-3.3',
        providerId: 'groq',
        configId: 'cfg-1',
        modelId: 'llama-3.3',
        name: 'Llama 3.3',
        description: '',
        contextWindow: 128000,
        maxOutputTokens: 8192,
        inputModalities: ['text'],
        outputModalities: ['text'],
        toolCalling: 'verified',
        streaming: 'verified',
        structuredOutput: 'verified',
        codingCapability: 'strong_coding',
        reasoningCapability: 'standard',
        availabilityStatus: 'available',
        freeTierEligibility: 'free_tier',
        rateLimitInfo: null,
        lastVerifiedDate: new Date().toISOString(),
        enabled: true,
        favorite: true,
      },
    ]);

    let callCount = 0;
    const mockFetch: typeof fetch = async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '',
                  tool_calls: [
                    {
                      id: 'tc_1',
                      function: {
                        name: 'write_file',
                        arguments: JSON.stringify({ path: 'README.md', content: '# Created by Molly' }),
                      },
                    },
                  ],
                },
                finish_reason: 'tool_calls',
              },
            ],
            usage: { prompt_tokens: 50, completion_tokens: 20 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Created README.md in the workspace.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 70, completion_tokens: 15 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const session = sessions.createSession({ projectPath: dir, originalPrompt: 'Create README.md' });
    const events: string[] = [];
    const agent = new AgentCore({
      db,
      router,
      sessions,
      artifacts,
      research,
      usage,
      approvalGate,
      getCredentials: async () => ({ apiKey: 'gsk_mock' }),
      emitEvent: (ev) => events.push(ev.type),
      fetchImpl: mockFetch,
    });

    await agent.runTurn({ sessionId: session.id, userMessage: 'Create README.md' });
    const readme = await readSafeFile('README.md', dir);
    expect(readme).toBe('# Created by Molly');
    expect(events).toContain('done');
    expect(usage.getSummary().totalRequests).toBe(2);
    db.close();
  });
});
