# Molly

<p align="center">
  <img src="Icon.png" alt="Molly logo" width="96" />
</p>

<h1 align="center">Molly</h1>
<p align="center">
  <b>A local-first AI coding agent for the desktop.</b><br/>
  Inspect workspaces, plan implementations, edit code, run commands, and verify results — all under your control.
</p>

<p align="center">
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-8b5cf6" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-37-47848f" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-3178c6" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-green" />
</p>

---

## ✨ Features

- **Multi-provider model routing** — Google Gemini, Groq, OpenRouter, Cerebras, SambaNova, NVIDIA NIM, Mistral, Cloudflare Workers AI, Cohere, and Hugging Face through one capability-aware router with rate-limit cooldowns and paid-fallback protection.
- **OS-encrypted credentials** — API keys are sealed with Electron `safeStorage` (Windows DPAPI / macOS Keychain / Linux libsecret). Keys are never stored in plaintext or exposed to the renderer.
- **Workspace-bounded tools** — The agent can inspect, read, write, search, and edit files only inside the selected project folder. Path traversal is blocked at the engine level.
- **Approval-gated commands** — Choose *ask before each command* or *full autonomous* mode. Destructive commands (`rm -rf`, `format`, registry edits, …) are always blocked.
- **Non-destructive checkpoints** — Git savepoints via `git stash create` + refs under `refs/molly-checkpoints/` — your working tree is never touched.
- **Persistent artifacts & research** — Versioned implementation plans with immutable original prompts live in `.molly/artifacts/`; cited research findings live in `.molly/research/`.
- **Integrated IDE surface** — Monaco Editor, xterm.js terminal, markdown-rendered agent stream, session history, and a usage/telemetry dashboard.
- **Local-first storage** — SQLite (`node:sqlite`) with versioned migrations keeps sessions, messages, models, and usage records on your machine.

## 🏗 Architecture

```
apps/desktop          Electron shell — main process, secure preload, React renderer
packages/
  shared              Domain types & IPC contract
  database            SQLite persistence + migrations (node:sqlite)
  provider-registry   Provider adapters & model discovery
  model-router        Capability-aware routing, cooldowns, free-tier protection
  agent-core          Streaming tool-using agent loop
  tool-engine         Restricted agent tools, approval gate, command runner
  workspace-engine    Safe path-bounded file ops, workspace inspection, git checkpoints
  session-manager     Persistent sessions & restart recovery
  artifact-engine     Versioned .molly/artifacts plans
  research-engine     Cited .molly/research findings
  usage-tracker       Request / token / error / rate-limit telemetry
  verification-engine Test & build verification runner
```

See [docs/technical-decisions.md](docs/technical-decisions.md) for the full decision report and [docs/providers.md](docs/providers.md) for provider research notes.

## 🚀 Getting Started

**Prerequisites:** Node.js ≥ 22.13 and pnpm 10.

```bash
git clone https://github.com/GHisDW/MollyApp.git
cd MollyApp
pnpm install
pnpm dev          # run the desktop app in development mode
```

On first launch, the onboarding wizard walks you through connecting a provider API key (Google AI Studio is the fastest free option) and picking a workspace folder.

## 🧪 Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Launch the Electron app with HMR |
| `pnpm build` | Build main, preload, and renderer bundles |
| `pnpm typecheck` | Type-check the whole workspace (`tsc -b`) |
| `pnpm test` | Run Vitest unit & integration tests (mocked providers) |
| `pnpm test:e2e` | Run the Playwright Electron end-to-end test |
| `pnpm package:win` | Build a Windows installer via electron-builder |

## 🔐 Security Model

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`
- API keys encrypted via OS keychain-backed `safeStorage`; only masked keys reach the UI
- All file tools resolve paths inside the workspace root — escapes throw a boundary error
- Dangerous command patterns are blocked before execution; approvals are required per-command in Mode A
- Strict CSP in the renderer; external links open via `shell.openExternal` with protocol allow-listing

## 📄 License

MIT © GHisDW
