export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        path TEXT NOT NULL UNIQUE,
        languages_json TEXT NOT NULL DEFAULT '[]',
        frameworks_json TEXT NOT NULL DEFAULT '[]',
        package_manager TEXT,
        test_command TEXT,
        build_command TEXT,
        has_git INTEGER NOT NULL DEFAULT 0,
        last_opened_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS provider_configs (
        id TEXT PRIMARY KEY,
        provider_id TEXT NOT NULL,
        label TEXT NOT NULL,
        credential_ref TEXT NOT NULL,
        masked_key TEXT NOT NULL,
        account_id TEXT,
        validation_status TEXT NOT NULL DEFAULT 'unvalidated',
        last_error TEXT,
        date_added TEXT NOT NULL,
        last_validated TEXT,
        last_successful_use TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        rate_limit_status TEXT NOT NULL DEFAULT 'unknown',
        rate_limit_reset_at TEXT,
        provider_reported_quota TEXT
      );

      CREATE TABLE IF NOT EXISTS models (
        id TEXT PRIMARY KEY,
        provider_id TEXT NOT NULL,
        config_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        context_window INTEGER,
        max_output_tokens INTEGER,
        input_modalities_json TEXT NOT NULL DEFAULT '["text"]',
        output_modalities_json TEXT NOT NULL DEFAULT '["text"]',
        tool_calling TEXT NOT NULL DEFAULT 'unknown',
        streaming TEXT NOT NULL DEFAULT 'unknown',
        structured_output TEXT NOT NULL DEFAULT 'unknown',
        coding_capability TEXT NOT NULL DEFAULT 'unknown',
        reasoning_capability TEXT NOT NULL DEFAULT 'unknown',
        availability_status TEXT NOT NULL DEFAULT 'available',
        free_tier_eligibility TEXT NOT NULL DEFAULT 'unknown',
        rate_limit_info TEXT,
        last_verified_date TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        favorite INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (config_id) REFERENCES provider_configs(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        project_id TEXT,
        project_path TEXT,
        original_prompt TEXT NOT NULL,
        selected_model_id TEXT,
        selected_provider_id TEXT,
        status TEXT NOT NULL DEFAULT 'idle',
        artifact_id TEXT,
        changed_files_json TEXT NOT NULL DEFAULT '[]',
        verification_status TEXT NOT NULL DEFAULT 'not_run',
        total_input_tokens INTEGER NOT NULL DEFAULT 0,
        total_output_tokens INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        model_id TEXT,
        provider_id TEXT,
        tool_calls_json TEXT,
        citations_json TEXT,
        input_tokens INTEGER,
        output_tokens INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS usage_records (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        project_id TEXT,
        provider_id TEXT NOT NULL,
        config_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        total_tokens INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        error_message TEXT,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        is_estimated INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS artifacts (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        project_path TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        immutable_original_prompt TEXT NOT NULL,
        requirements_json TEXT NOT NULL DEFAULT '[]',
        acceptance_criteria_json TEXT NOT NULL DEFAULT '[]',
        workspace_inspection_summary TEXT NOT NULL DEFAULT '',
        technical_research_summary TEXT NOT NULL DEFAULT '',
        implementation_decisions_json TEXT NOT NULL DEFAULT '[]',
        plan_steps_json TEXT NOT NULL DEFAULT '[]',
        checklist_json TEXT NOT NULL DEFAULT '[]',
        files_modified_json TEXT NOT NULL DEFAULT '[]',
        test_evidence_json TEXT NOT NULL DEFAULT '[]',
        screenshots_json TEXT NOT NULL DEFAULT '[]',
        unresolved_issues_json TEXT NOT NULL DEFAULT '[]',
        completion_status TEXT NOT NULL DEFAULT 'draft',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS research_findings (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        topic TEXT NOT NULL,
        claim TEXT NOT NULL,
        fact_type TEXT NOT NULL,
        source_url TEXT NOT NULL,
        source_title TEXT NOT NULL,
        source_type TEXT NOT NULL,
        relevant_version TEXT,
        confidence TEXT NOT NULL,
        date_accessed TEXT NOT NULL,
        linked_artifact_id TEXT
      );

      CREATE TABLE IF NOT EXISTS verification_results (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        project_path TEXT NOT NULL,
        kind TEXT NOT NULL,
        command TEXT NOT NULL,
        passed INTEGER NOT NULL,
        summary TEXT NOT NULL,
        output TEXT NOT NULL,
        console_errors_json TEXT NOT NULL DEFAULT '[]',
        screenshots_json TEXT NOT NULL DEFAULT '[]',
        duration_ms INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS execution_events (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_session_id ON messages(session_id);
      CREATE INDEX IF NOT EXISTS idx_usage_created_at ON usage_records(created_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_updated_at ON sessions(updated_at);
      CREATE INDEX IF NOT EXISTS idx_models_provider ON models(provider_id, config_id);
    `,
  },
  {
    version: 2,
    name: 'add_cost_usd_to_usage_records',
    sql: `ALTER TABLE usage_records ADD COLUMN cost_usd REAL NOT NULL DEFAULT 0;`,
  },
];
