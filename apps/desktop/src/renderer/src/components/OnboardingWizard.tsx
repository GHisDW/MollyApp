import { useState } from 'react';
import type {
  AppSettings,
  ExecutionMode,
  ModelInfo,
  ProviderCatalogEntry,
  ProviderId,
  ValidationResult,
} from '@molly/shared';
import { CheckCircle2, ChevronRight, ExternalLink, Eye, EyeOff, FolderOpen, KeyRound, Shield, Sparkles } from 'lucide-react';

interface OnboardingWizardProps {
  catalog: ProviderCatalogEntry[];
  settings: AppSettings;
  onComplete: (patch: Partial<AppSettings>) => Promise<void>;
  onSkip: () => Promise<void>;
  onProviderSaved: () => Promise<void>;
  onWorkspaceSelected: (path: string) => Promise<void>;
}

export function OnboardingWizard({
  catalog,
  settings,
  onComplete,
  onSkip,
  onProviderSaved,
  onWorkspaceSelected,
}: OnboardingWizardProps) {
  const [step, setStep] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('google-gemini');
  const [label, setLabel] = useState('Primary Key');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [savedModels, setSavedModels] = useState<ModelInfo[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [workspacePath, setWorkspacePath] = useState<string>(settings.defaultWorkspacePath ?? '');
  const [executionMode, setExecutionMode] = useState<ExecutionMode>(settings.executionMode);
  const [error, setError] = useState<string | null>(null);

  const provider = catalog.find((c) => c.id === selectedProvider) ?? catalog[0];

  const handleValidateAndSave = async () => {
    if (!apiKey.trim()) {
      setError('Please paste your API key first.');
      return;
    }
    setError(null);
    setValidating(true);
    try {
      const res = await window.molly.validateProviderKey({
        providerId: selectedProvider,
        apiKey,
        accountId: accountId || undefined,
      });
      setValidation(res);
      if (res.valid) {
        const saved = await window.molly.saveProviderConfig({
          providerId: selectedProvider,
          label,
          apiKey,
          accountId: accountId || undefined,
        });
        setSavedModels(saved.models);
        if (saved.models[0]) {
          setSelectedModelId(saved.models[0].id);
        }
        await onProviderSaved();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setValidating(false);
    }
  };

  const handleBrowseWorkspace = async () => {
    const dir = await window.molly.selectWorkspaceFolder();
    if (dir) {
      setWorkspacePath(dir);
      await onWorkspaceSelected(dir);
    }
  };

  const handleFinish = async () => {
    await onComplete({
      onboardingCompleted: true,
      defaultModelId: selectedModelId || settings.defaultModelId,
      defaultWorkspacePath: workspacePath || settings.defaultWorkspacePath,
      executionMode,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0c10]/95 backdrop-blur-md p-6">
      <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#13131a] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/20 text-violet-400">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Welcome to Molly</h2>
              <p className="text-xs text-[#9898a6]">Step {step + 1} of 5 • Setup & Security</p>
            </div>
          </div>
          <button
            onClick={() => void onSkip()}
            className="text-xs text-[#9898a6] hover:text-white transition-colors px-2 py-1 rounded"
          >
            Skip for now
          </button>
        </div>

        <div className="p-6 space-y-5 min-h-[340px]">
          {step === 0 && (
            <div className="space-y-4">
              <h1 className="text-xl font-semibold text-white">Your local-first AI coding agent</h1>
              <p className="text-sm text-[#9898a6] leading-relaxed">
                Molly inspects your workspace, researches documentation with traceable sources, creates versioned
                implementation artifacts, edits code, runs commands, and verifies results with tests and Playwright.
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-xl border border-white/10 bg-[#1a1a24] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-violet-300 mb-1">
                    <Shield className="h-3.5 w-3.5" /> OS-Encrypted Keys
                  </div>
                  <p className="text-xs text-[#9898a6]">
                    API keys are encrypted with Windows DPAPI via Electron safeStorage. Never stored in plaintext.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#1a1a24] p-3.5">
                  <div className="flex items-center gap-2 text-xs font-medium text-violet-300 mb-1">
                    <KeyRound className="h-3.5 w-3.5" /> Bring Your Own Provider
                  </div>
                  <p className="text-xs text-[#9898a6]">
                    Accounts and quotas are managed directly by your chosen provider (Gemini, Groq, OpenRouter, etc.).
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 1 && provider && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-white">Select & Connect an AI Provider</h2>
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                {catalog.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedProvider(p.id);
                      setValidation(null);
                      setError(null);
                    }}
                    className={`text-left rounded-lg border p-2.5 transition-colors ${
                      selectedProvider === p.id
                        ? 'border-violet-500 bg-violet-500/15 text-white'
                        : 'border-white/10 bg-[#1a1a24] text-[#9898a6] hover:border-white/20'
                    }`}
                  >
                    <div className="text-xs font-medium text-white">{p.name}</div>
                    <div className="text-[11px] text-[#9898a6] truncate">{p.freeTierSummary}</div>
                  </button>
                ))}
              </div>

              <div className="rounded-xl border border-white/10 bg-[#1a1a24] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white">{provider.name}</span>
                  <button
                    onClick={() => void window.molly.openExternalUrl(provider.apiKeyUrl)}
                    className="inline-flex items-center gap-1 text-xs text-violet-400 hover:text-violet-300"
                  >
                    Get API Key <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Key label"
                    className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                  <div className="col-span-2 relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={provider.keyPrefixHint ? `Paste API key (${provider.keyPrefixHint})` : 'Paste API key'}
                      className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 pr-8 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      className="absolute right-2 top-1.5 text-[#9898a6] hover:text-white"
                    >
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                {provider.authMethod === 'api_key_and_account_id' && (
                  <input
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    placeholder="Cloudflare Account ID"
                    className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                )}
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#9898a6]">{provider.freeTierSummary}</span>
                  <button
                    onClick={() => void handleValidateAndSave()}
                    disabled={validating}
                    className="rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {validating ? 'Validating...' : 'Validate & Save'}
                  </button>
                </div>
                {error && <p className="text-xs text-rose-400">{error}</p>}
                {validation && (
                  <p className={`text-xs flex items-center gap-1.5 ${validation.valid ? 'text-emerald-400' : 'text-rose-400'}`}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> {validation.message}
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-white">Select Default Model</h2>
              {savedModels.length === 0 ? (
                <p className="text-xs text-[#9898a6]">
                  No models discovered yet. You can configure providers and models anytime in the Providers & Models tab.
                </p>
              ) : (
                <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                  {savedModels.slice(0, 40).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setSelectedModelId(m.id)}
                      className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs ${
                        selectedModelId === m.id
                          ? 'border-violet-500 bg-violet-500/15 text-white'
                          : 'border-white/10 bg-[#1a1a24] text-[#9898a6]'
                      }`}
                    >
                      <div>
                        <div className="font-medium text-white">{m.name}</div>
                        <div className="text-[11px] text-[#9898a6]">{m.modelId}</div>
                      </div>
                      <span className="text-[11px] text-violet-300">
                        {m.contextWindow ? `${Math.round(m.contextWindow / 1000)}k ctx` : 'Unknown ctx'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-white">Select Project Workspace</h2>
              <p className="text-xs text-[#9898a6]">
                Choose the folder Molly will inspect, edit, and verify. Molly enforces strict workspace boundaries.
              </p>
              <div className="flex items-center gap-2">
                <input
                  value={workspacePath}
                  onChange={(e) => setWorkspacePath(e.target.value)}
                  placeholder="No folder selected"
                  className="flex-1 rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white"
                />
                <button
                  onClick={() => void handleBrowseWorkspace()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1a1a24] border border-white/10 hover:border-violet-500 px-3 py-2 text-xs text-white"
                >
                  <FolderOpen className="h-3.5 w-3.5" /> Browse
                </button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <h2 className="text-base font-semibold text-white">Choose Execution Mode</h2>
              <div className="grid grid-cols-1 gap-3">
                <button
                  onClick={() => setExecutionMode('ask_before_command')}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    executionMode === 'ask_before_command'
                      ? 'border-violet-500 bg-violet-500/15'
                      : 'border-white/10 bg-[#1a1a24]'
                  }`}
                >
                  <div className="text-sm font-medium text-white">Mode A: Ask before each command (Recommended)</div>
                  <p className="text-xs text-[#9898a6] mt-1">
                    Shows the exact command, working directory, reason, and expected effect before running.
                  </p>
                </button>
                <button
                  onClick={() => setExecutionMode('full_autonomous')}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    executionMode === 'full_autonomous'
                      ? 'border-violet-500 bg-violet-500/15'
                      : 'border-white/10 bg-[#1a1a24]'
                  }`}
                >
                  <div className="text-sm font-medium text-white">Mode B: Full autonomous</div>
                  <p className="text-xs text-[#9898a6] mt-1">
                    Runs routine workspace commands independently while still blocking destructive/out-of-workspace operations.
                  </p>
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 bg-[#0f0f15] px-6 py-3.5">
          <button
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="rounded-lg px-3 py-1.5 text-xs text-[#9898a6] hover:text-white disabled:opacity-40"
          >
            Back
          </button>
          {step < 4 ? (
            <button
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 py-1.5 text-xs font-medium text-white"
            >
              Continue <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 py-1.5 text-xs font-medium text-white"
            >
              Launch Molly
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
