import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { MollyDatabase } from '@molly/database';
import type { ResearchFinding } from '@molly/shared';

export class ResearchEngine {
  constructor(private readonly db: MollyDatabase) {}

  public async addFinding(input: Omit<ResearchFinding, 'id' | 'dateAccessed'>): Promise<ResearchFinding> {
    const finding: ResearchFinding = {
      ...input,
      id: crypto.randomUUID(),
      dateAccessed: new Date().toISOString(),
    };
    this.db.addResearchFinding(finding);

    if (finding.projectPath) {
      await this.persistFindingToWorkspace(finding);
    }
    return finding;
  }

  public listFindings(projectPath?: string): ResearchFinding[] {
    return this.db.listResearchFindings(projectPath);
  }

  public searchFindings(query: string, projectPath?: string): ResearchFinding[] {
    const q = query.toLowerCase();
    return this.listFindings(projectPath).filter(
      (f) =>
        f.topic.toLowerCase().includes(q) ||
        f.claim.toLowerCase().includes(q) ||
        f.sourceTitle.toLowerCase().includes(q) ||
        f.sourceUrl.toLowerCase().includes(q),
    );
  }

  private async persistFindingToWorkspace(finding: ResearchFinding): Promise<void> {
    const dir = path.join(finding.projectPath, '.molly', 'research');
    await fs.mkdir(dir, { recursive: true });
    const slug = finding.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
    const mdPath = path.join(dir, `${slug}.md`);

    const block = [
      `## ${finding.topic} (${finding.factType})`,
      `- **Claim:** ${finding.claim}`,
      `- **Source:** [${finding.sourceTitle}](${finding.sourceUrl}) (${finding.sourceType})`,
      `- **Version:** ${finding.relevantVersion ?? 'Unspecified'}`,
      `- **Confidence:** ${finding.confidence}`,
      `- **Accessed:** ${finding.dateAccessed}`,
      '',
    ].join('\n');

    await fs.appendFile(mdPath, block, 'utf8');
  }
}
