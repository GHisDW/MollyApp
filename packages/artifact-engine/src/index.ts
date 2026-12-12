import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { MollyDatabase } from '@molly/database';
import type { ArtifactKind, ArtifactRecord } from '@molly/shared';

export class ArtifactEngine {
  constructor(private readonly db: MollyDatabase) {}

  public async create(input: {
    sessionId?: string;
    projectPath: string;
    kind: ArtifactKind;
    title: string;
    originalPrompt: string;
    workspaceInspectionSummary?: string;
  }): Promise<ArtifactRecord> {
    const now = new Date().toISOString();
    const artifact: ArtifactRecord = {
      id: crypto.randomUUID(),
      sessionId: input.sessionId ?? null,
      projectPath: input.projectPath,
      kind: input.kind,
      title: input.title,
      version: 1,
      immutableOriginalPrompt: input.originalPrompt,
      requirements: [],
      acceptanceCriteria: [],
      workspaceInspectionSummary: input.workspaceInspectionSummary ?? '',
      technicalResearchSummary: '',
      implementationDecisions: [],
      planSteps: [],
      checklist: [],
      filesModified: [],
      testEvidence: [],
      screenshots: [],
      unresolvedIssues: [],
      completionStatus: 'draft',
      createdAt: now,
      updatedAt: now,
    };
    this.db.saveArtifact(artifact);
    await this.persistArtifactToWorkspace(artifact);
    return artifact;
  }

  public async update(id: string, patch: Partial<ArtifactRecord>): Promise<ArtifactRecord> {
    const existing = this.db.listArtifacts().find((a) => a.id === id);
    if (!existing) throw new Error(`Artifact not found: ${id}`);

    // Enforce immutability of original prompt!
    const updated: ArtifactRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      immutableOriginalPrompt: existing.immutableOriginalPrompt,
      version: existing.version + 1,
      updatedAt: new Date().toISOString(),
    };
    this.db.saveArtifact(updated);
    await this.persistArtifactToWorkspace(updated);
    return updated;
  }

  public list(projectPath?: string): ArtifactRecord[] {
    return this.db.listArtifacts(projectPath);
  }

  private async persistArtifactToWorkspace(artifact: ArtifactRecord): Promise<void> {
    if (!artifact.projectPath) return;
    const dir = path.join(artifact.projectPath, '.molly', 'artifacts');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${artifact.id}.json`), JSON.stringify(artifact, null, 2), 'utf8');
  }
}
