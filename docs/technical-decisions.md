# Molly — Technical Decision Report

**Date:** 2026-12-13
**Workspace:** `d:\Molly` (verified empty prior to scaffolding)
**Host Environment:** Windows, Node.js `v24.13.1`, npm `11.8.0`, pnpm `10.33.2`, Git `2.54.0.windows.1`. Python is not configured on PATH, making zero-native-compilation dependencies strongly preferred.

---

## 1. Architecture & Monorepo Structure

We adopt a **pnpm workspace monorepo** (`pnpm-workspace.yaml`) with strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`) separating Electron desktop shell from domain packages:

```
molly/
  apps/
    desktop/                # electron-vite app (main, preload, renderer)
  packages/
    shared/                 # Shared types, IPC schemas, design tokens, constants
    database/               # SQLite schema, migrations, repositories (node:sqlite)
    provider-registry/      # Extensible provider adapters + model discovery
    model-router/           # Capability-aware routing, rate-limit backoff, fallback
    usage-tracker/          # Request/token/error/rate-limit telemetry
    workspace-engine/       # Safe workspace inspection, file ops, git checkpoints
    research-engine/        # .molly/research/ storage, citations, web/doc findings
    artifact-engine/        # .molly/artifacts/ versioned plans, checklists, evidence
    tool-engine/            # Restricted tool layer, approval gates, terminal runner
    session-manager/        # Persistent sessions, messages, restore/resume
    agent-core/             # Streaming tool-using agent loop, cancellation, handoff
    verification-engine/    # Test runner, Playwright/Electron verification, screenshots
  tests/                    # Integration & E2E (Vitest + Playwright)
  .molly/research/          # Research artifacts (separate from source code)
```

## 2. Key Technical Decisions

### 2.1 Electron Build & Bundling: `electron-vite` + Vite + React 19 + Tailwind CSS v4
- **Decision:** Use `electron-vite` with Vite, React, TypeScript, and Tailwind CSS.
- **Rationale:** `electron-vite` provides first-class TypeScript support for `main`, `preload`, and `renderer` with HMR for renderer and fast rebuilds for main/preload.
- **Security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` on `BrowserWindow`, restricted `contextBridge` preload API with Zod/type-validated IPC channels.

### 2.2 SQLite Persistence: Built-in `node:sqlite` (`DatabaseSync`)
- **Decision:** Use Node.js's built-in `node:sqlite` (`DatabaseSync`) in the Electron main process (and Node test runners).
- **Rationale:** Environment audit showed Python is unavailable on PATH, so `better-sqlite3` (`node-gyp` C++ compilation) would fail or require Visual Studio C++ Build Tools. Electron 36+ bundles Node 22+ with native `node:sqlite`, requiring **zero native compilation** while providing synchronous, transactional SQLite performance.
- **Migrations:** Custom versioned SQL migration runner in `packages/database` storing schema version in `schema_migrations`.

### 2.3 Secure Credential Storage: Electron `safeStorage` Async API
- **Decision:** Use Electron's `safeStorage.encryptStringAsync` / `decryptStringAsync` (Windows DPAPI) to encrypt API keys into an OS-protected keystore file in `app.getPath('userData')`, while storing only non-secret metadata (configuration ID, provider, label, masked preview, validation status, timestamps) in SQLite.
- **Rationale:** Zero native `keytar` compilation needed; uses Windows DPAPI natively; ensures no plaintext keys in project files, SQLite, logs, or crash reports.

### 2.4 Terminal Management: Node `child_process.spawn` + `xterm.js`
- **Decision:** Stream interactive/command-scoped PowerShell/cmd processes via Node `child_process.spawn` in `packages/tool-engine` to an `xterm.js` terminal component in the renderer over IPC.
- **Rationale:** Avoids `node-pty` C++ compilation issues on Windows while supporting real-time stdout/stderr streaming, working directory enforcement, timeouts, cancellation (`taskkill /PID /T /F` on Windows), and command approval gates.

### 2.5 Monaco Editor: `@monaco-editor/react` + Local `monaco-editor` + Vite `?worker`
- **Decision:** Bundle `monaco-editor` locally and configure `self.MonacoEnvironment` with Vite `?worker` imports and `loader.config({ monaco })`.
- **Rationale:** Works 100% offline in Electron without external CDN requests, preserving CSP security.

### 2.6 AI Provider Infrastructure
- **Decision:** Implement an adapter interface (`ProviderAdapter`) supporting:
  1. **Native Google Gemini adapter** (`generativelanguage.googleapis.com/v1beta`)
  2. **OpenAI-compatible adapter** parameterized for **Groq**, **OpenRouter**, **Cerebras**, **SambaNova**, **NVIDIA NIM**, **Mistral**, **Hugging Face Inference**, and **Cloudflare Workers AI**
  3. **Cohere v2 adapter**
- **Strict Honesty Rules:** Never invent quotas or model capabilities; distinguish provider-reported metadata from Molly-observed usage and unknown fields; never silently route to a paid model.

### 2.7 Verification: Vitest + Playwright (`_electron.launch`)
- **Decision:** Use **Vitest** for unit/integration tests across all `packages/*` (with mocked provider responses for CI) and **Playwright** (`_electron.launch`) for real desktop UI E2E verification, console error checking, and screenshot capture.
