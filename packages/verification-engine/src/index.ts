import crypto from 'node:crypto';
import type { MollyDatabase } from '@molly/database';
import type { VerificationResultRecord } from '@molly/shared';
import { executeWorkspaceCommand } from '@molly/tool-engine';
import { inspectWorkspace } from '@molly/workspace-engine';

export class VerificationEngine {
  constructor(private readonly db: MollyDatabase) {}

  public async runVerification(input: {
    projectPath: string;
    sessionId?: string;
    kind: 'vitest' | 'build' | 'command';
    command?: string;
  }): Promise<VerificationResultRecord> {
    const inspection = await inspectWorkspace(input.projectPath);
    let command = input.command?.trim();
    if (!command) {
      if (input.kind === 'vitest') {
        command = inspection.testCommand || 'npx vitest run';
      } else if (input.kind === 'build') {
        command = inspection.buildCommand || 'npm run build';
      } else {
        command = inspection.testCommand || 'echo "No verification command specified"';
      }
    }

    const res = await executeWorkspaceCommand({
      command,
      cwd: input.projectPath,
      workspaceRoot: input.projectPath,
      timeoutMs: 180_000,
    });

    const passed = res.exitCode === 0 && !res.timedOut;
    const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    const record: VerificationResultRecord = {
      id: crypto.randomUUID(),
      sessionId: input.sessionId ?? null,
      projectPath: input.projectPath,
      kind: input.kind,
      command,
      passed,
      summary: passed
        ? `Verification (${input.kind}) passed in ${res.durationMs}ms.`
        : `Verification (${input.kind}) failed with exit code ${res.exitCode}.`,
      output: output.slice(0, 32_000),
      consoleErrors: [],
      screenshots: [],
      durationMs: res.durationMs,
      createdAt: new Date().toISOString(),
    };

    return this.db.addVerificationResult(record);
  }

  public listResults(projectPath?: string): VerificationResultRecord[] {
    return this.db.listVerificationResults(projectPath);
  }
}
