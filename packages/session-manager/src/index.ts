import crypto from 'node:crypto';
import type { MollyDatabase } from '@molly/database';
import type { CreateSessionInput, MessageRecord, ProviderId, SessionRecord } from '@molly/shared';

export class SessionManager {
  constructor(private readonly db: MollyDatabase) {}

  public createSession(input: CreateSessionInput & { projectId?: string | null }): SessionRecord {
    const now = new Date().toISOString();
    const title =
      input.title?.trim() ||
      (input.originalPrompt.trim().slice(0, 60) + (input.originalPrompt.trim().length > 60 ? '...' : '')) ||
      'New Task';

    const session: SessionRecord = {
      id: crypto.randomUUID(),
      title,
      projectId: input.projectId ?? null,
      projectPath: input.projectPath ?? null,
      originalPrompt: input.originalPrompt,
      selectedModelId: input.modelId ?? null,
      selectedProviderId: input.providerId ?? null,
      status: 'idle',
      artifactId: null,
      changedFiles: [],
      verificationStatus: 'not_run',
      totalInputTokens: 0,
      totalOutputTokens: 0,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    return this.db.saveSession(session);
  }

  public getSessionWithMessages(sessionId: string): { session: SessionRecord; messages: MessageRecord[] } | null {
    const session = this.db.getSession(sessionId);
    if (!session) return null;
    const messages = this.db.listMessages(sessionId);
    return { session, messages };
  }

  public listSessions(filter?: { projectId?: string; status?: string; search?: string; includeArchived?: boolean }): SessionRecord[] {
    return this.db.listSessions(filter);
  }

  public updateSession(
    sessionId: string,
    patch: Partial<Pick<SessionRecord, 'title' | 'status' | 'artifactId' | 'changedFiles' | 'verificationStatus' | 'archived' | 'selectedModelId' | 'selectedProviderId' | 'totalInputTokens' | 'totalOutputTokens'>>,
  ): SessionRecord {
    const existing = this.db.getSession(sessionId);
    if (!existing) throw new Error(`Session not found: ${sessionId}`);
    const updated: SessionRecord = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    return this.db.saveSession(updated);
  }

  public appendMessage(msg: Omit<MessageRecord, 'id' | 'createdAt'>): MessageRecord {
    const record: MessageRecord = {
      ...msg,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    this.db.addMessage(record);
    return record;
  }

  public deleteSession(sessionId: string): void {
    this.db.deleteSession(sessionId);
  }

  public recoverInterruptedSessions(): number {
    return this.db.markRunningSessionsInterrupted();
  }
}
