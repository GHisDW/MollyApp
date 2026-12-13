import { useState } from 'react';
import type {
  AppSettings,
  ModelInfo,
  ModelSupportCheck,
  ProviderCatalogEntry,
  ProviderConfigRecord,
  ProviderId,
  ValidationResult,
} from '@molly/shared';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Search,
  Star,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

interface ProvidersViewProps {
  catalog: ProviderCatalogEntry[];
  configs: ProviderConfigRecord[];
  models: ModelInfo[];
  settings: AppSettings;
  onRefresh: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
}

export function ProvidersView({
  catalog,
  configs,
  models,
  settings,
  onRefresh,
  onUpdateSettings,
}: ProvidersViewProps) {
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('google-gemini');
  const [label, setLabel] = useState('Primary Key');
  const [apiKey, setApiKey] = useState('');
  const [accountId, setAccountId] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [modelSearch, setModelSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [capabilityFilter, setCapabilityFilter] = useState<string>('all');

  // Model support checker state ("does this provider still support this model?")
  const [checkProvider, setCheckProvider] = useState<ProviderId>('google-gemini');
  const [checkModelId, setCheckModelId] = useState('');
  const [checkApiKey, setCheckApiKey] = useState('');
  const [checkAccountId, setCheckAccountId] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<ModelSupportCheck | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const providerEntry = catalog.find((p) => p.id === selectedProvider) ?? catalog[0];

  const handleValidate = async () => {
    if (!apiKey.trim()) {
      setError('Enter an API key to validate.');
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
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setValidating(false);
    }
  };

  const handleSave = async () => {
    if (!apiKey.trim()) {
      setError('Enter an API key before saving.');
      return;
    }
    setError(null);
    setValidating(true);
    try {
      const res = await window.molly.saveProviderConfig({
        providerId: selectedProvider,
        label,
        apiKey,
        accountId: accountId || undefined,
      });
      setApiKey('');
      setValidation({
        valid: res.config.validationStatus === 'valid',
        status: res.config.validationStatus === 'valid' ? 'valid' : 'invalid',
        message: res.config.lastError || `Saved configuration with ${res.models.length} discovered models.`,
        discoveredModelsCount: res.models.length,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setValidating(false);
    }
  };

  const handleCheckSupport = async () => {
    if (!checkModelId.trim() || !checkApiKey.trim()) {
      setCheckError('Enter a model ID and API key to check.');
      return;
    }
    setCheckError(null);
    setCheckResult(null);
    setChecking(true);
    try {
      const res = await window.molly.checkModelSupport({
        providerId: checkProvider,
        modelId: checkModelId.trim(),
        apiKey: checkApiKey,
        accountId: checkAccountId || undefined,
      });
      setCheckResult(res);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  };

  const filteredModels = models.filter((m) => {
    if (providerFilter !== 'all' && m.providerId !== providerFilter) return false;
    if (capabilityFilter === 'tool_calling' && m.toolCalling !== 'verified') return false;
    if (capabilityFilter === 'coding' && m.codingCapability !== 'strong_coding') return false;
    if (capabilityFilter === 'free' && m.freeTierEligibility !== 'free_tier') return false;
    if (modelSearch.trim()) {
      const q = modelSearch.toLowerCase();
      return m.name.toLowerCase().includes(q) || m.modelId.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Providers & Models</h1>
          <p className="text-xs text-[#9898a6]">
            Manage OS-encrypted API keys, validate connections, and inspect verified model capabilities.
          </p>
        </div>
      </div>

      {/* Add Provider Key Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#13131a] p-4 space-y-2">
          <div className="text-xs font-medium text-[#9898a6] uppercase tracking-wider mb-2">Provider Catalogue</div>
          <div className="space-y-1 max-h-72 overflow-y-auto pr-1">
            {catalog.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  setSelectedProvider(p.id);
                  setValidation(null);
                  setError(null);
                }}
                className={`w-full text-left rounded-lg px-3 py-2 text-xs transition-colors ${
                  selectedProvider === p.id
                    ? 'bg-violet-500/20 text-white border border-violet-500/40'
                    : 'text-[#9898a6] hover:bg-white/5 hover:text-white border border-transparent'
                }`}
              >
                <div className="font-medium text-white">{p.name}</div>
                <div className="text-[11px] text-[#9898a6] truncate">{p.shortDescription}</div>
              </button>
            ))}
          </div>
        </div>

        {providerEntry && (
          <div className="lg:col-span-2 rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-white">{providerEntry.name}</h2>
                <p className="text-xs text-[#9898a6] mt-0.5">{providerEntry.shortDescription}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => void window.molly.openExternalUrl(providerEntry.websiteUrl)}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#9898a6] hover:text-white"
                >
                  Docs <ExternalLink className="h-3 w-3" />
                </button>
                <button
                  onClick={() => void window.molly.openExternalUrl(providerEntry.apiKeyUrl)}
                  className="inline-flex items-center gap-1 rounded-lg bg-violet-500/20 border border-violet-500/30 px-2.5 py-1 text-xs text-violet-300 hover:bg-violet-500/30"
                >
                  Create API Key <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#1a1a24] p-3 text-xs text-[#9898a6]">
              <span className="font-medium text-white">Free Tier / Access:</span> {providerEntry.freeTierSummary}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-[#9898a6] mb-1">Configuration Label</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] text-[#9898a6] mb-1">API Key (Encrypted via OS DPAPI)</label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={providerEntry.keyPrefixHint ? `e.g. ${providerEntry.keyPrefixHint}` : 'Paste API key'}
                    className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 pr-9 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-2 text-[#9898a6] hover:text-white"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            {providerEntry.authMethod === 'api_key_and_account_id' && (
              <div>
                <label className="block text-[11px] text-[#9898a6] mb-1">Cloudflare Account ID</label>
                <input
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  placeholder="32-character Cloudflare Account ID"
                  className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[#9898a6]">
                Accounts and quotas are managed by {providerEntry.name}. Multiple keys do not multiply account quotas.
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => void handleValidate()}
                  disabled={validating}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white hover:bg-white/5 disabled:opacity-50"
                >
                  {validating ? 'Checking...' : 'Validate'}
                </button>
                <button
                  onClick={() => void handleSave()}
                  disabled={validating}
                  className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                >
                  Save Key
                </button>
              </div>
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}
            {validation && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  validation.valid
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                }`}
              >
                {validation.valid ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                <span>{validation.message}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Model Support Checker */}
      <div className="rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Does the provider still support a model?</h3>
            <p className="text-xs text-[#9898a6]">
              Query the provider's live model catalogue to confirm a model is still offered before using it.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] text-[#9898a6] mb-1">Provider</label>
            <select
              value={checkProvider}
              onChange={(e) => setCheckProvider(e.target.value as ProviderId)}
              className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            >
              {catalog.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[#9898a6] mb-1">Model ID</label>
            <input
              value={checkModelId}
              onChange={(e) => setCheckModelId(e.target.value)}
              placeholder="e.g. gemini-2.5-flash"
              className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[#9898a6] mb-1">API Key</label>
            <input
              value={checkApiKey}
              onChange={(e) => setCheckApiKey(e.target.value)}
              type="password"
              placeholder="API key"
              className="w-full rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-1 flex h-[34px]">
            <button
              onClick={() => void handleCheckSupport()}
              disabled={checking || !checkModelId.trim() || !checkApiKey.trim()}
              className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 py-1.5 text-xs font-medium text-white disabled:opacity-50 w-full"
            >
              {checking ? 'Checking…' : 'Check support'}
            </button>
          </div>
        </div>
        {checkError && <p className="text-xs text-rose-400">{checkError}</p>}
        {checkResult && (
          <div
            className={`rounded-lg border px-3 py-2.5 text-xs ${
              checkResult.status === 'supported'
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : checkResult.status === 'unsupported'
                ? 'border-rose-500/30 bg-rose-500/10'
                : 'border-white/10 bg-[#1a1a24]'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-medium text-white">{checkResult.modelId}</span>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] ${
                  checkResult.status === 'supported'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : checkResult.status === 'unsupported'
                    ? 'bg-rose-500/20 text-rose-300'
                    : 'bg-white/10 text-[#9898a6]'
                }`}
              >
                {checkResult.supported ? 'Still supported' : checkResult.status === 'unsupported' ? 'Not supported' : 'Unknown'}
              </span>
            </div>
            {checkResult.note && <p className="text-xs text-[#9898a6]">{checkResult.note}</p>}
            <p className="text-[10px] text-[#9898a6]">
              Checked {new Date(checkResult.checkedAt).toLocaleString()} on {checkResult.providerId}
            </p>
          </div>
        )}
      </div>

      {/* Configured Keys & Health */}
      <div className="rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-3">
        <h3 className="text-sm font-semibold text-white">Configured Provider Keys ({configs.length})</h3>
        {configs.length === 0 ? (
          <p className="text-xs text-[#9898a6]">No provider keys configured yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {configs.map((cfg) => (
              <div key={cfg.id} className="rounded-lg border border-white/10 bg-[#1a1a24] p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-violet-400" />
                    <span className="text-xs font-medium text-white">{cfg.label}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#9898a6]">{cfg.providerId}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        void window.molly.refreshProviderModels(cfg.id).then(() => onRefresh())
                      }
                      title="Re-validate & refresh models"
                      className="rounded p-1 text-[#9898a6] hover:bg-white/10 hover:text-white"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => void window.molly.deleteProviderConfig(cfg.id).then(() => onRefresh())}
                      title="Remove key"
                      className="rounded p-1 text-[#9898a6] hover:bg-rose-500/20 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#9898a6]">
                  <span>Key: {cfg.maskedKey}</span>
                  <span
                    className={
                      cfg.validationStatus === 'valid'
                        ? 'text-emerald-400'
                        : cfg.validationStatus === 'rate_limited'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }
                  >
                    {cfg.validationStatus}
                  </span>
                </div>
                <div className="text-[11px] text-[#9898a6]">
                  Quota: {cfg.providerReportedQuota ?? 'Not available from provider'} • Last validated:{' '}
                  {cfg.lastValidated ? new Date(cfg.lastValidated).toLocaleString() : 'Never'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Model Catalogue */}
      <div className="rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">Model Catalogue ({filteredModels.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#9898a6] absolute left-2.5 top-2" />
              <input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Search models..."
                className="rounded-lg border border-white/10 bg-[#0c0c10] pl-8 pr-3 py-1.5 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0c0c10] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">All Providers</option>
              {catalog.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={capabilityFilter}
              onChange={(e) => setCapabilityFilter(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0c0c10] px-2.5 py-1.5 text-xs text-white"
            >
              <option value="all">All Capabilities</option>
              <option value="tool_calling">Tool Calling Verified</option>
              <option value="coding">Strong Coding</option>
              <option value="free">Free Tier</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[11px] text-[#9898a6]">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Provider</th>
                <th className="py-2 pr-3">Context</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Tier</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredModels.slice(0, 100).map((m) => (
                <tr key={m.id} className="hover:bg-white/[0.02]">
                  <td className="py-2 pr-3">
                    <div className="font-medium text-white">{m.name}</div>
                    <div className="text-[11px] text-[#9898a6]">{m.modelId}</div>
                  </td>
                  <td className="py-2 pr-3 text-[#9898a6]">{m.providerId}</td>
                  <td className="py-2 pr-3 text-[#9898a6]">
                    {m.contextWindow ? `${Math.round(m.contextWindow / 1000)}k` : 'Unknown'}
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        m.availabilityStatus === 'available'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                      title={m.rateLimitInfo ?? undefined}
                    >
                      {m.availabilityStatus === 'available' ? 'Usable' : 'Unavailable'}
                    </span>
                    {m.rateLimitInfo && (
                      <div className="text-[10px] text-[#9a9aa6] mt-0.5 max-w-[180px] truncate" title={m.rateLimitInfo}>
                        {m.rateLimitInfo}
                      </div>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-[#9898a6]">{m.freeTierEligibility}</td>
                  <td className="py-2 text-right space-x-2">
                    <button
                      onClick={() =>
                        void window.molly.updateModelPreferences(m.id, { favorite: !m.favorite }).then(() => onRefresh())
                      }
                      className={`p-1 rounded ${m.favorite ? 'text-amber-400' : 'text-[#9898a6] hover:text-white'}`}
                      title="Favorite"
                    >
                      <Star className="h-3.5 w-3.5 inline" />
                    </button>
                    <button
                      onClick={() => void onUpdateSettings({ defaultModelId: m.id })}
                      className={`rounded px-2 py-0.5 text-[11px] ${
                        settings.defaultModelId === m.id
                          ? 'bg-violet-600 text-white'
                          : 'border border-white/10 text-[#9898a6] hover:text-white'
                      }`}
                    >
                      {settings.defaultModelId === m.id ? 'Default' : 'Set Default'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
