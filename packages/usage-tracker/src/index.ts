import crypto from 'node:crypto';
import type { MollyDatabase } from '@molly/database';
import type { ProviderId, UsageRecord } from '@molly/shared';

export class UsageTracker {
  constructor(private readonly db: MollyDatabase) {}

  public record(input: Omit<UsageRecord, 'id' | 'totalTokens' | 'createdAt'>): UsageRecord {
    const rec: UsageRecord = {
      ...input,
      id: crypto.randomUUID(),
      totalTokens: input.inputTokens + input.outputTokens,
      createdAt: new Date().toISOString(),
    };
    this.db.addUsageRecord(rec);
    return rec;
  }

  public list(filter?: { providerId?: ProviderId; sessionId?: string; limit?: number }): UsageRecord[] {
    return this.db.listUsageRecords(filter);
  }

  public getSummary(): {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalErrors: number;
    rateLimitEvents: number;
    byProvider: Record<string, { requests: number; tokens: number; errors: number }>;
  } {
    const records = this.db.listUsageRecords({ limit: 5000 });
    const byProvider: Record<string, { requests: number; tokens: number; errors: number }> = {};
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalErrors = 0;
    let rateLimitEvents = 0;

    for (const r of records) {
      totalInputTokens += r.inputTokens;
      totalOutputTokens += r.outputTokens;
      if (r.status === 'error') totalErrors += 1;
      if (r.status === 'rate_limited') rateLimitEvents += 1;

      const bucket = (byProvider[r.providerId] ??= { requests: 0, tokens: 0, errors: 0 });
      bucket.requests += 1;
      bucket.tokens += r.totalTokens;
      if (r.status !== 'success') bucket.errors += 1;
    }

    return {
      totalRequests: records.length,
      totalInputTokens,
      totalOutputTokens,
      totalErrors,
      rateLimitEvents,
      byProvider,
    };
  }
}
