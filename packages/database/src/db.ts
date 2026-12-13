import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './migrations.js';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type ArtifactRecord,
  type MessageRecord,
  type ModelInfo,
  type ProjectRecord,
  type ProviderConfigRecord,
  type ProviderId,
  type ResearchFinding,
  type SessionRecord,
  type UsageRecord,
  type VerificationResultRecord,
} from '@molly/shared';
import fs from 'node:fs';
import path from 'node:path';

export class MollyDatabase {
  public readonly db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.runMigrations();
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      this.db.exec('BEGIN;');
      try {
        this.db.exec(migration.sql);
        this.db
          .prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
          .run(migration.version, migration.name, new Date().toISOString());
        this.db.exec('COMMIT;');
      } catch (err) {
        this.db.exec('ROLLBACK;');
        throw err;
      }
    }
  }

  public close(): void {
    this.db.close();
  }

  // --- Settings ---
  public getSettings(): AppSettings {
    const row = this.db.prepare('SELECT value_json FROM settings WHERE key = ?').get('app_settings') as
      | { value_json: string }
      | undefined;
    if (!row) return { ...DEFAULT_APP_SETTINGS };
    try {
      return { ...DEFAULT_APP_SETTINGS, ...JSON.parse(row.value_json) };
    } catch {
      return { ...DEFAULT_APP_SETTINGS };
    }
  }

  public updateSettings(patch: Partial<AppSettings>): AppSettings {
    const merged = { ...this.getSettings(), ...patch };
    this.db
      .prepare(
        `INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      )
      .run('app_settings', JSON.stringify(merged), new Date().toISOString());
    return merged;
  }

  // --- Projects ---
  public upsertProject(project: ProjectRecord): ProjectRecord {
    this.db
      .prepare(
        `INSERT INTO projects (id, name, path, languages_json, frameworks_json, package_manager, test_command, build_command, has_git, last_opened_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(path) DO UPDATE SET
           name = excluded.name,
           languages_json = excluded.languages_json,
           frameworks_json = excluded.frameworks_json,
           package_manager = excluded.package_manager,
           test_command = excluded.test_command,
           build_command = excluded.build_command,
           has_git = excluded.has_git,
           last_opened_at = excluded.last_opened_at`,
      )
      .run(
        project.id,
        project.name,
        project.path,
        JSON.stringify(project.languages),
        JSON.stringify(project.frameworks),
        project.packageManager,
        project.testCommand,
        project.buildCommand,
        project.hasGit ? 1 : 0,
        project.lastOpenedAt,
        project.createdAt,
      );
    const saved = this.db.prepare('SELECT * FROM projects WHERE path = ?').get(project.path) as Record<string, unknown>;
    return this.mapProject(saved);
  }

  public listProjects(): ProjectRecord[] {
    const rows = this.db.prepare('SELECT * FROM projects ORDER BY last_opened_at DESC').all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProject(r));
  }

  private mapProject(row: Record<string, unknown>): ProjectRecord {
    return {
      id: String(row.id),
      name: String(row.name),
      path: String(row.path),
      languages: JSON.parse(String(row.languages_json || '[]')),
      frameworks: JSON.parse(String(row.frameworks_json || '[]')),
      packageManager: row.package_manager ? String(row.package_manager) : null,
      testCommand: row.test_command ? String(row.test_command) : null,
      buildCommand: row.build_command ? String(row.build_command) : null,
      hasGit: Boolean(row.has_git),
      lastOpenedAt: String(row.last_opened_at),
      createdAt: String(row.created_at),
    };
  }

  // --- Provider Configs ---
  public saveProviderConfig(config: ProviderConfigRecord): ProviderConfigRecord {
    this.db
      .prepare(
        `INSERT INTO provider_configs (
          id, provider_id, label, credential_ref, masked_key, account_id,
          validation_status, last_error, date_added, last_validated, last_successful_use,
          enabled, rate_limit_status, rate_limit_reset_at, provider_reported_quota
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          label = excluded.label,
          masked_key = excluded.masked_key,
          account_id = excluded.account_id,
          validation_status = excluded.validation_status,
          last_error = excluded.last_error,
          last_validated = excluded.last_validated,
          last_successful_use = excluded.last_successful_use,
          enabled = excluded.enabled,
          rate_limit_status = excluded.rate_limit_status,
          rate_limit_reset_at = excluded.rate_limit_reset_at,
          provider_reported_quota = excluded.provider_reported_quota`,
      )
      .run(
        config.id,
        config.providerId,
        config.label,
        config.credentialRef,
        config.maskedKey,
        config.accountId ?? null,
        config.validationStatus,
        config.lastError ?? null,
        config.dateAdded,
        config.lastValidated ?? null,
        config.lastSuccessfulUse ?? null,
        config.enabled ? 1 : 0,
        config.rateLimitStatus,
        config.rateLimitResetAt ?? null,
        config.providerReportedQuota ?? null,
      );
    return config;
  }

  public listProviderConfigs(): ProviderConfigRecord[] {
    const rows = this.db.prepare('SELECT * FROM provider_configs ORDER BY date_added DESC').all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProviderConfig(r));
  }

  public getProviderConfig(id: string): ProviderConfigRecord | null {
    const row = this.db.prepare('SELECT * FROM provider_configs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapProviderConfig(row) : null;
  }

  public deleteProviderConfig(id: string): void {
    this.db.prepare('DELETE FROM provider_configs WHERE id = ?').run(id);
  }

  private mapProviderConfig(row: Record<string, unknown>): ProviderConfigRecord {
    return {
      id: String(row.id),
      providerId: String(row.provider_id) as ProviderId,
      label: String(row.label),
      credentialRef: String(row.credential_ref),
      maskedKey: String(row.masked_key),
      accountId: row.account_id ? String(row.account_id) : undefined,
      validationStatus: String(row.validation_status) as ProviderConfigRecord['validationStatus'],
      lastError: row.last_error ? String(row.last_error) : undefined,
      dateAdded: String(row.date_added),
      lastValidated: row.last_validated ? String(row.last_validated) : undefined,
      lastSuccessfulUse: row.last_successful_use ? String(row.last_successful_use) : undefined,
      enabled: Boolean(row.enabled),
      rateLimitStatus: String(row.rate_limit_status) as ProviderConfigRecord['rateLimitStatus'],
      rateLimitResetAt: row.rate_limit_reset_at ? String(row.rate_limit_reset_at) : undefined,
      providerReportedQuota: row.provider_reported_quota ? String(row.provider_reported_quota) : undefined,
    };
  }

  // --- Models ---
  public replaceModelsForConfig(configId: string, models: ModelInfo[]): void {
    const existing = this.listModels().filter((m) => m.configId === configId);
    const existingPrefs = new Map(existing.map((m) => [m.id, { enabled: m.enabled, favorite: m.favorite }]));

    this.db.exec('BEGIN;');
    try {
      this.db.prepare('DELETE FROM models WHERE config_id = ?').run(configId);
      const stmt = this.db.prepare(
        `INSERT INTO models (
          id, provider_id, config_id, model_id, name, description,
          context_window, max_output_tokens, input_modalities_json, output_modalities_json,
          tool_calling, streaming, structured_output, coding_capability, reasoning_capability,
          availability_status, free_tier_eligibility, rate_limit_info, last_verified_date, enabled, favorite
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const m of models) {
        const pref = existingPrefs.get(m.id);
        stmt.run(
          m.id,
          m.providerId,
          m.configId,
          m.modelId,
          m.name,
          m.description,
          m.contextWindow,
          m.maxOutputTokens,
          JSON.stringify(m.inputModalities),
          JSON.stringify(m.outputModalities),
          m.toolCalling,
          m.streaming,
          m.structuredOutput,
          m.codingCapability,
          m.reasoningCapability,
          m.availabilityStatus,
          m.freeTierEligibility,
          m.rateLimitInfo,
          m.lastVerifiedDate,
          (pref ? pref.enabled : m.enabled) ? 1 : 0,
          (pref ? pref.favorite : m.favorite) ? 1 : 0,
        );
      }
      this.db.exec('COMMIT;');
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  public listModels(filter?: { providerId?: ProviderId; onlyEnabled?: boolean; search?: string }): ModelInfo[] {
    let sql = 'SELECT * FROM models WHERE 1=1';
    const params: Array<string | number> = [];
    if (filter?.providerId) {
      sql += ' AND provider_id = ?';
      params.push(filter.providerId);
    }
    if (filter?.onlyEnabled) {
      sql += ' AND enabled = 1';
    }
    if (filter?.search) {
      sql += ' AND (name LIKE ? OR model_id LIKE ? OR description LIKE ?)';
      const q = `%${filter.search}%`;
      params.push(q, q, q);
    }
    sql += ' ORDER BY favorite DESC, name ASC';
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapModel(r));
  }

  public updateModelPreferences(id: string, patch: { enabled?: boolean; favorite?: boolean }): ModelInfo {
    const existing = this.db.prepare('SELECT * FROM models WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) throw new Error(`Model not found: ${id}`);
    const enabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : Number(existing.enabled);
    const favorite = patch.favorite !== undefined ? (patch.favorite ? 1 : 0) : Number(existing.favorite);
    this.db.prepare('UPDATE models SET enabled = ?, favorite = ? WHERE id = ?').run(enabled, favorite, id);
    const updated = this.db.prepare('SELECT * FROM models WHERE id = ?').get(id) as Record<string, unknown>;
    return this.mapModel(updated);
  }

  private mapModel(row: Record<string, unknown>): ModelInfo {
    return {
      id: String(row.id),
      providerId: String(row.provider_id) as ProviderId,
      configId: String(row.config_id),
      modelId: String(row.model_id),
      name: String(row.name),
      description: String(row.description ?? ''),
      contextWindow: row.context_window !== null && row.context_window !== undefined ? Number(row.context_window) : null,
      maxOutputTokens: row.max_output_tokens !== null && row.max_output_tokens !== undefined ? Number(row.max_output_tokens) : null,
      inputModalities: JSON.parse(String(row.input_modalities_json || '["text"]')),
      outputModalities: JSON.parse(String(row.output_modalities_json || '["text"]')),
      toolCalling: String(row.tool_calling) as ModelInfo['toolCalling'],
      streaming: String(row.streaming) as ModelInfo['streaming'],
      structuredOutput: String(row.structured_output) as ModelInfo['structuredOutput'],
      codingCapability: String(row.coding_capability) as ModelInfo['codingCapability'],
      reasoningCapability: String(row.reasoning_capability) as ModelInfo['reasoningCapability'],
      availabilityStatus: String(row.availability_status) as ModelInfo['availabilityStatus'],
      freeTierEligibility: String(row.free_tier_eligibility) as ModelInfo['freeTierEligibility'],
      rateLimitInfo: row.rate_limit_info ? String(row.rate_limit_info) : null,
      lastVerifiedDate: String(row.last_verified_date),
      enabled: Boolean(row.enabled),
      favorite: Boolean(row.favorite),
    };
  }

  // --- Sessions & Messages ---
  public saveSession(session: SessionRecord): SessionRecord {
    this.db
      .prepare(
        `INSERT INTO sessions (
          id, title, project_id, project_path, original_prompt, selected_model_id, selected_provider_id,
          status, artifact_id, changed_files_json, verification_status, total_input_tokens, total_output_tokens,
          archived, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          selected_model_id = excluded.selected_model_id,
          selected_provider_id = excluded.selected_provider_id,
          status = excluded.status,
          artifact_id = excluded.artifact_id,
          changed_files_json = excluded.changed_files_json,
          verification_status = excluded.verification_status,
          total_input_tokens = excluded.total_input_tokens,
          total_output_tokens = excluded.total_output_tokens,
          archived = excluded.archived,
          updated_at = excluded.updated_at`,
      )
      .run(
        session.id,
        session.title,
        session.projectId,
        session.projectPath,
        session.originalPrompt,
        session.selectedModelId,
        session.selectedProviderId,
        session.status,
        session.artifactId,
        JSON.stringify(session.changedFiles),
        session.verificationStatus,
        session.totalInputTokens,
        session.totalOutputTokens,
        session.archived ? 1 : 0,
        session.createdAt,
        session.updatedAt,
      );
    return session;
  }

  public getSession(id: string): SessionRecord | null {
    const row = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? this.mapSession(row) : null;
  }

  public listSessions(filter?: { projectId?: string; status?: string; search?: string; includeArchived?: boolean }): SessionRecord[] {
    let sql = 'SELECT * FROM sessions WHERE 1=1';
    const params: Array<string | number> = [];
    if (!filter?.includeArchived) {
      sql += ' AND archived = 0';
    }
    if (filter?.projectId) {
      sql += ' AND project_id = ?';
      params.push(filter.projectId);
    }
    if (filter?.status) {
      sql += ' AND status = ?';
      params.push(filter.status);
    }
    if (filter?.search) {
      sql += ' AND (title LIKE ? OR original_prompt LIKE ?)';
      const q = `%${filter.search}%`;
      params.push(q, q);
    }
    sql += ' ORDER BY updated_at DESC';
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapSession(r));
  }

  public deleteSession(id: string): void {
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
  }

  public markRunningSessionsInterrupted(): number {
    const res = this.db
      .prepare(`UPDATE sessions SET status = 'interrupted', updated_at = ? WHERE status IN ('running', 'awaiting_approval')`)
      .run(new Date().toISOString());
    return Number(res.changes ?? 0);
  }

  private mapSession(row: Record<string, unknown>): SessionRecord {
    return {
      id: String(row.id),
      title: String(row.title),
      projectId: row.project_id ? String(row.project_id) : null,
      projectPath: row.project_path ? String(row.project_path) : null,
      originalPrompt: String(row.original_prompt),
      selectedModelId: row.selected_model_id ? String(row.selected_model_id) : null,
      selectedProviderId: row.selected_provider_id ? (String(row.selected_provider_id) as ProviderId) : null,
      status: String(row.status) as SessionRecord['status'],
      artifactId: row.artifact_id ? String(row.artifact_id) : null,
      changedFiles: JSON.parse(String(row.changed_files_json || '[]')),
      verificationStatus: String(row.verification_status) as SessionRecord['verificationStatus'],
      totalInputTokens: Number(row.total_input_tokens ?? 0),
      totalOutputTokens: Number(row.total_output_tokens ?? 0),
      archived: Boolean(row.archived),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  public addMessage(msg: MessageRecord): MessageRecord {
    this.db
      .prepare(
        `INSERT INTO messages (id, session_id, role, content, model_id, provider_id, tool_calls_json, citations_json, input_tokens, output_tokens, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        msg.id,
        msg.sessionId,
        msg.role,
        msg.content,
        msg.modelId ?? null,
        msg.providerId ?? null,
        msg.toolCalls ? JSON.stringify(msg.toolCalls) : null,
        msg.citations ? JSON.stringify(msg.citations) : null,
        msg.inputTokens ?? null,
        msg.outputTokens ?? null,
        msg.createdAt,
      );
    return msg;
  }

  public listMessages(sessionId: string): MessageRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC')
      .all(sessionId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      role: String(r.role) as MessageRecord['role'],
      content: String(r.content),
      modelId: r.model_id ? String(r.model_id) : undefined,
      providerId: r.provider_id ? (String(r.provider_id) as ProviderId) : undefined,
      toolCalls: r.tool_calls_json ? JSON.parse(String(r.tool_calls_json)) : undefined,
      citations: r.citations_json ? JSON.parse(String(r.citations_json)) : undefined,
      inputTokens: r.input_tokens !== null && r.input_tokens !== undefined ? Number(r.input_tokens) : undefined,
      outputTokens: r.output_tokens !== null && r.output_tokens !== undefined ? Number(r.output_tokens) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  // --- Usage ---
  public addUsageRecord(record: UsageRecord): void {
    this.db
      .prepare(
        `INSERT INTO usage_records (id, session_id, project_id, provider_id, config_id, model_id, input_tokens, output_tokens, total_tokens, status, error_message, latency_ms, is_estimated, cost_usd, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.sessionId,
        record.projectId,
        record.providerId,
        record.configId,
        record.modelId,
        record.inputTokens,
        record.outputTokens,
        record.totalTokens,
        record.status,
        record.errorMessage,
        record.latencyMs,
        record.isEstimated ? 1 : 0,
        record.costUsd ?? 0,
        record.createdAt,
      );
  }

  public listUsageRecords(filter?: { providerId?: ProviderId; sessionId?: string; limit?: number }): UsageRecord[] {
    let sql = 'SELECT * FROM usage_records WHERE 1=1';
    const params: Array<string | number> = [];
    if (filter?.providerId) {
      sql += ' AND provider_id = ?';
      params.push(filter.providerId);
    }
    if (filter?.sessionId) {
      sql += ' AND session_id = ?';
      params.push(filter.sessionId);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(filter?.limit ?? 200);
    const rows = this.db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      sessionId: r.session_id ? String(r.session_id) : null,
      projectId: r.project_id ? String(r.project_id) : null,
      providerId: String(r.provider_id) as ProviderId,
      configId: String(r.config_id),
      modelId: String(r.model_id),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      totalTokens: Number(r.total_tokens),
      status: String(r.status) as UsageRecord['status'],
      errorMessage: r.error_message ? String(r.error_message) : null,
      latencyMs: Number(r.latency_ms),
      isEstimated: Boolean(r.is_estimated),
      costUsd: r.cost_usd ? Number(r.cost_usd) : 0,
      createdAt: String(r.created_at),
    }));
  }

  // --- Artifacts ---
  public saveArtifact(artifact: ArtifactRecord): ArtifactRecord {
    this.db
      .prepare(
        `INSERT INTO artifacts (
          id, session_id, project_path, kind, title, version, immutable_original_prompt,
          requirements_json, acceptance_criteria_json, workspace_inspection_summary,
          technical_research_summary, implementation_decisions_json, plan_steps_json,
          checklist_json, files_modified_json, test_evidence_json, screenshots_json,
          unresolved_issues_json, completion_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          version = excluded.version,
          requirements_json = excluded.requirements_json,
          acceptance_criteria_json = excluded.acceptance_criteria_json,
          workspace_inspection_summary = excluded.workspace_inspection_summary,
          technical_research_summary = excluded.technical_research_summary,
          implementation_decisions_json = excluded.implementation_decisions_json,
          plan_steps_json = excluded.plan_steps_json,
          checklist_json = excluded.checklist_json,
          files_modified_json = excluded.files_modified_json,
          test_evidence_json = excluded.test_evidence_json,
          screenshots_json = excluded.screenshots_json,
          unresolved_issues_json = excluded.unresolved_issues_json,
          completion_status = excluded.completion_status,
          updated_at = excluded.updated_at`,
      )
      .run(
        artifact.id,
        artifact.sessionId,
        artifact.projectPath,
        artifact.kind,
        artifact.title,
        artifact.version,
        artifact.immutableOriginalPrompt,
        JSON.stringify(artifact.requirements),
        JSON.stringify(artifact.acceptanceCriteria),
        artifact.workspaceInspectionSummary,
        artifact.technicalResearchSummary,
        JSON.stringify(artifact.implementationDecisions),
        JSON.stringify(artifact.planSteps),
        JSON.stringify(artifact.checklist),
        JSON.stringify(artifact.filesModified),
        JSON.stringify(artifact.testEvidence),
        JSON.stringify(artifact.screenshots),
        JSON.stringify(artifact.unresolvedIssues),
        artifact.completionStatus,
        artifact.createdAt,
        artifact.updatedAt,
      );
    return artifact;
  }

  public listArtifacts(projectPath?: string): ArtifactRecord[] {
    const rows = projectPath
      ? (this.db.prepare('SELECT * FROM artifacts WHERE project_path = ? ORDER BY updated_at DESC').all(projectPath) as Array<
          Record<string, unknown>
        >)
      : (this.db.prepare('SELECT * FROM artifacts ORDER BY updated_at DESC').all() as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id),
      sessionId: r.session_id ? String(r.session_id) : null,
      projectPath: String(r.project_path),
      kind: String(r.kind) as ArtifactRecord['kind'],
      title: String(r.title),
      version: Number(r.version),
      immutableOriginalPrompt: String(r.immutable_original_prompt),
      requirements: JSON.parse(String(r.requirements_json || '[]')),
      acceptanceCriteria: JSON.parse(String(r.acceptance_criteria_json || '[]')),
      workspaceInspectionSummary: String(r.workspace_inspection_summary ?? ''),
      technicalResearchSummary: String(r.technical_research_summary ?? ''),
      implementationDecisions: JSON.parse(String(r.implementation_decisions_json || '[]')),
      planSteps: JSON.parse(String(r.plan_steps_json || '[]')),
      checklist: JSON.parse(String(r.checklist_json || '[]')),
      filesModified: JSON.parse(String(r.files_modified_json || '[]')),
      testEvidence: JSON.parse(String(r.test_evidence_json || '[]')),
      screenshots: JSON.parse(String(r.screenshots_json || '[]')),
      unresolvedIssues: JSON.parse(String(r.unresolved_issues_json || '[]')),
      completionStatus: String(r.completion_status) as ArtifactRecord['completionStatus'],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  // --- Research Findings ---
  public addResearchFinding(finding: ResearchFinding): ResearchFinding {
    this.db
      .prepare(
        `INSERT INTO research_findings (id, project_path, topic, claim, fact_type, source_url, source_title, source_type, relevant_version, confidence, date_accessed, linked_artifact_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        finding.id,
        finding.projectPath,
        finding.topic,
        finding.claim,
        finding.factType,
        finding.sourceUrl,
        finding.sourceTitle,
        finding.sourceType,
        finding.relevantVersion,
        finding.confidence,
        finding.dateAccessed,
        finding.linkedArtifactId,
      );
    return finding;
  }

  public listResearchFindings(projectPath?: string): ResearchFinding[] {
    const rows = projectPath
      ? (this.db.prepare('SELECT * FROM research_findings WHERE project_path = ? ORDER BY date_accessed DESC').all(projectPath) as Array<
          Record<string, unknown>
        >)
      : (this.db.prepare('SELECT * FROM research_findings ORDER BY date_accessed DESC').all() as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id),
      projectPath: String(r.project_path),
      topic: String(r.topic),
      claim: String(r.claim),
      factType: String(r.fact_type) as ResearchFinding['factType'],
      sourceUrl: String(r.source_url),
      sourceTitle: String(r.source_title),
      sourceType: String(r.source_type) as ResearchFinding['sourceType'],
      relevantVersion: r.relevant_version ? String(r.relevant_version) : null,
      confidence: String(r.confidence) as ResearchFinding['confidence'],
      dateAccessed: String(r.date_accessed),
      linkedArtifactId: r.linked_artifact_id ? String(r.linked_artifact_id) : null,
    }));
  }

  // --- Verification Results ---
  public addVerificationResult(result: VerificationResultRecord): VerificationResultRecord {
    this.db
      .prepare(
        `INSERT INTO verification_results (id, session_id, project_path, kind, command, passed, summary, output, console_errors_json, screenshots_json, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        result.id,
        result.sessionId,
        result.projectPath,
        result.kind,
        result.command,
        result.passed ? 1 : 0,
        result.summary,
        result.output,
        JSON.stringify(result.consoleErrors),
        JSON.stringify(result.screenshots),
        result.durationMs,
        result.createdAt,
      );
    return result;
  }

  public listVerificationResults(projectPath?: string): VerificationResultRecord[] {
    const rows = projectPath
      ? (this.db.prepare('SELECT * FROM verification_results WHERE project_path = ? ORDER BY created_at DESC').all(projectPath) as Array<
          Record<string, unknown>
        >)
      : (this.db.prepare('SELECT * FROM verification_results ORDER BY created_at DESC').all() as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: String(r.id),
      sessionId: r.session_id ? String(r.session_id) : null,
      projectPath: String(r.project_path),
      kind: String(r.kind) as VerificationResultRecord['kind'],
      command: String(r.command),
      passed: Boolean(r.passed),
      summary: String(r.summary),
      output: String(r.output),
      consoleErrors: JSON.parse(String(r.console_errors_json || '[]')),
      screenshots: JSON.parse(String(r.screenshots_json || '[]')),
      durationMs: Number(r.duration_ms),
      createdAt: String(r.created_at),
    }));
  }
}
