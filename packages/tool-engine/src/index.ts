import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import type { ApprovalRequest, ExecutionMode } from '@molly/shared';
import {
  createGitCheckpoint,
  getGitStatus,
  inspectWorkspace,
  listDirectoryEntries,
  readSafeFile,
  resolveSafeWorkspacePath,
  searchWorkspaceFiles,
  writeSafeFile,
} from '@molly/workspace-engine';
import type { ArtifactEngine } from '@molly/artifact-engine';
import type { ResearchEngine } from '@molly/research-engine';

const DANGEROUS_COMMAND_PATTERNS: RegExp[] = [
  /\bformat\s+[a-z]:/i,
  /\bdel\s+\/s\s+\/q\s+[a-z]:\\/i,
  /\brm\s+-rf\s+\/(\s|$)/i,
  /\bRemove-Item\b.*-Recurse.*([a-z]:\\|\/)/i,
  /\breg\s+(delete|add)\b/i,
  /\bnet\s+user\b/i,
  /\bshutdown\b/i,
  /\bInvoke-WebRequest\b.*\|\s*(iex|Invoke-Expression)/i,
  /\bcurl\b.*\|\s*(sh|bash|iex)/i,
];

export function isDangerousCommand(command: string): string | null {
  for (const pattern of DANGEROUS_COMMAND_PATTERNS) {
    if (pattern.test(command)) {
      return `Blocked potentially destructive or privileged command matching ${pattern.source}`;
    }
  }
  return null;
}

export class ApprovalGate {
  private readonly pending = new Map<
    string,
    {
      request: ApprovalRequest;
      resolve: (decision: 'approve' | 'deny') => void;
    }
  >();

  public requestApproval(input: Omit<ApprovalRequest, 'id' | 'createdAt'>): {
    request: ApprovalRequest;
    promise: Promise<'approve' | 'deny'>;
  } {
    const request: ApprovalRequest = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };

    const promise = new Promise<'approve' | 'deny'>((resolve) => {
      this.pending.set(request.id, { request, resolve });
    });

    return { request, promise };
  }

  public resolveApproval(approvalId: string, decision: 'approve' | 'deny'): boolean {
    const entry = this.pending.get(approvalId);
    if (!entry) return false;
    this.pending.delete(approvalId);
    entry.resolve(decision);
    return true;
  }

  public listPending(sessionId?: string): ApprovalRequest[] {
    const all = Array.from(this.pending.values()).map((v) => v.request);
    return sessionId ? all.filter((r) => r.sessionId === sessionId) : all;
  }

  public denyAllForSession(sessionId: string): void {
    for (const [id, entry] of this.pending.entries()) {
      if (entry.request.sessionId === sessionId) {
        this.pending.delete(id);
        entry.resolve('deny');
      }
    }
  }
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

export async function executeWorkspaceCommand(options: {
  command: string;
  cwd: string;
  workspaceRoot: string;
  shell?: 'powershell' | 'cmd';
  timeoutMs?: number;
  signal?: AbortSignal;
  onData?: (chunk: string, stream: 'stdout' | 'stderr') => void;
}): Promise<CommandResult> {
  const safeCwd = resolveSafeWorkspacePath(options.workspaceRoot, options.cwd);
  const danger = isDangerousCommand(options.command);
  if (danger) {
    throw new Error(danger);
  }

  const timeoutMs = options.timeoutMs ?? 120_000;
  const start = Date.now();
  const isWin = process.platform === 'win32';
  const shellBin = isWin ? (options.shell === 'cmd' ? 'cmd.exe' : 'powershell.exe') : '/bin/sh';
  const shellArgs = isWin
    ? options.shell === 'cmd'
      ? ['/c', options.command]
      : ['-NoProfile', '-NonInteractive', '-Command', options.command]
    : ['-c', options.command];

  return new Promise<CommandResult>((resolve, reject) => {
    const child = spawn(shellBin, shellArgs, {
      cwd: safeCwd,
      windowsHide: true,
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const killTree = () => {
      if (!child.pid) return;
      if (isWin) {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        child.kill('SIGKILL');
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killTree();
    }, timeoutMs);

    const onAbort = () => {
      killTree();
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout.on('data', (buf: Buffer) => {
      const text = buf.toString('utf8');
      stdout += text;
      options.onData?.(text, 'stdout');
    });

    child.stderr.on('data', (buf: Buffer) => {
      const text = buf.toString('utf8');
      stderr += text;
      options.onData?.(text, 'stderr');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      resolve({
        exitCode: code ?? (timedOut ? 124 : 1),
        stdout: stdout.slice(0, 32_000),
        stderr: stderr.slice(0, 16_000),
        durationMs: Date.now() - start,
        timedOut,
      });
    });
  });
}

export interface AgentToolContext {
  sessionId: string;
  workspaceRoot: string;
  executionMode: ExecutionMode;
  shell: 'powershell' | 'cmd';
  timeoutMs: number;
  artifactId?: string | null;
  approvalGate: ApprovalGate;
  artifactEngine: ArtifactEngine;
  researchEngine: ResearchEngine;
  signal?: AbortSignal;
  onApprovalRequired?: (req: ApprovalRequest) => void;
  onFileModified?: (filePath: string) => void;
}

export const AGENT_TOOL_DEFINITIONS = [
  {
    name: 'inspect_workspace',
    description: 'Inspect the project workspace to detect languages, frameworks, package manager, scripts, and git status.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'list_directory',
    description: 'List files and subdirectories inside a workspace directory.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Relative path inside workspace (default ".")' } },
      required: [],
    },
  },
  {
    name: 'read_file',
    description: 'Read a text file inside the workspace.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Relative or workspace-scoped file path' } },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a file inside the workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Relative or workspace-scoped file path' },
        content: { type: 'string', description: 'Full file content' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'edit_file',
    description: 'Replace an exact target substring in an existing workspace file.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        target: { type: 'string', description: 'Exact existing text to replace' },
        replacement: { type: 'string', description: 'New replacement text' },
      },
      required: ['path', 'target', 'replacement'],
    },
  },
  {
    name: 'search_files',
    description: 'Search for a text query across workspace files.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
    },
  },
  {
    name: 'run_command',
    description: 'Execute a terminal command inside the workspace (subject to execution mode approval).',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string' },
        reason: { type: 'string', description: 'Why this command is needed' },
        expectedEffect: { type: 'string', description: 'Expected outcome of running this command' },
      },
      required: ['command', 'reason', 'expectedEffect'],
    },
  },
  {
    name: 'git_status',
    description: 'Check git branch, modified files, and diff summary in the workspace.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'create_checkpoint',
    description: 'Create a non-destructive Git checkpoint before major modifications.',
    parameters: {
      type: 'object',
      properties: { label: { type: 'string' } },
      required: ['label'],
    },
  },
  {
    name: 'add_research_finding',
    description: 'Record a verified technical research finding into .molly/research/ with source URL.',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string' },
        claim: { type: 'string' },
        factType: { type: 'string', enum: ['confirmed_fact', 'recommendation', 'assumption'] },
        sourceUrl: { type: 'string' },
        sourceTitle: { type: 'string' },
      },
      required: ['topic', 'claim', 'factType', 'sourceUrl', 'sourceTitle'],
    },
  },
];

export async function executeAgentTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AgentToolContext,
): Promise<string> {
  switch (toolName) {
    case 'inspect_workspace': {
      const info = await inspectWorkspace(ctx.workspaceRoot);
      return JSON.stringify(info, null, 2);
    }
    case 'list_directory': {
      const rel = typeof args.path === 'string' && args.path ? args.path : '.';
      const entries = await listDirectoryEntries(rel, ctx.workspaceRoot);
      return JSON.stringify(entries, null, 2);
    }
    case 'read_file': {
      const content = await readSafeFile(String(args.path), ctx.workspaceRoot);
      return content.slice(0, 32_000);
    }
    case 'write_file': {
      const p = String(args.path);
      await writeSafeFile(p, String(args.content ?? ''), ctx.workspaceRoot);
      ctx.onFileModified?.(p);
      return `Wrote file ${p} successfully.`;
    }
    case 'edit_file': {
      const p = String(args.path);
      const target = String(args.target ?? '');
      const replacement = String(args.replacement ?? '');
      const existing = await readSafeFile(p, ctx.workspaceRoot);
      if (!existing.includes(target)) {
        throw new Error(`Target text not found in ${p}.`);
      }
      const updated = existing.replace(target, replacement);
      await writeSafeFile(p, updated, ctx.workspaceRoot);
      ctx.onFileModified?.(p);
      return `Edited ${p} successfully.`;
    }
    case 'search_files': {
      const matches = await searchWorkspaceFiles(ctx.workspaceRoot, String(args.query ?? ''));
      return JSON.stringify(matches, null, 2);
    }
    case 'git_status': {
      const st = await getGitStatus(ctx.workspaceRoot);
      return JSON.stringify(st, null, 2);
    }
    case 'create_checkpoint': {
      const cp = await createGitCheckpoint(ctx.workspaceRoot, String(args.label ?? 'agent-checkpoint'));
      return JSON.stringify(cp);
    }
    case 'add_research_finding': {
      const finding = await ctx.researchEngine.addFinding({
        projectPath: ctx.workspaceRoot,
        topic: String(args.topic ?? 'General'),
        claim: String(args.claim ?? ''),
        factType: (args.factType as 'confirmed_fact' | 'recommendation' | 'assumption') ?? 'confirmed_fact',
        sourceUrl: String(args.sourceUrl ?? ''),
        sourceTitle: String(args.sourceTitle ?? ''),
        sourceType: 'official_docs',
        relevantVersion: null,
        confidence: 'verified',
        linkedArtifactId: ctx.artifactId ?? null,
      });
      return `Recorded research finding ${finding.id}.`;
    }
    case 'run_command': {
      const command = String(args.command ?? '');
      const reason = String(args.reason ?? 'Execute project command');
      const expectedEffect = String(args.expectedEffect ?? 'Produce command output');
      const danger = isDangerousCommand(command);
      if (danger) {
        throw new Error(danger);
      }

      if (ctx.executionMode === 'ask_before_command') {
        const { request, promise } = ctx.approvalGate.requestApproval({
          sessionId: ctx.sessionId,
          command,
          cwd: ctx.workspaceRoot,
          reason,
          expectedEffect,
        });
        ctx.onApprovalRequired?.(request);
        const decision = await promise;
        if (decision === 'deny') {
          return `Command denied by user: "${command}"`;
        }
      }

      const result = await executeWorkspaceCommand({
        command,
        cwd: ctx.workspaceRoot,
        workspaceRoot: ctx.workspaceRoot,
        shell: ctx.shell,
        timeoutMs: ctx.timeoutMs,
        signal: ctx.signal,
      });

      return JSON.stringify(
        {
          exitCode: result.exitCode,
          timedOut: result.timedOut,
          durationMs: result.durationMs,
          stdout: result.stdout,
          stderr: result.stderr,
        },
        null,
        2,
      );
    }
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}
