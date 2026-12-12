import { useEffect, useState } from 'react';
import type { AppSettings, ExecutionMode } from '@molly/shared';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => Promise<void>;
  onReopenOnboarding: () => void;
}

export function SettingsView({ settings, onUpdate, onReopenOnboarding }: SettingsViewProps) {
  const [tab, setTab] = useState<'appearance' | 'execution' | 'agent' | 'storage'>('appearance');
  const [appInfo, setAppInfo] = useState<{ version: string; platform: string; userDataPath: string } | null>(null);

  useEffect(() => {
    void window.molly.getAppInfo().then(setAppInfo);
  }, []);

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-white">Settings</h1>
        <p className="text-xs text-[#9898a6]">Configure Molly appearance, execution boundaries, agent limits, and storage.</p>
      </div>

      <div className="flex gap-2 border-b border-white/10 pb-2">
        {(
          [
            ['appearance', 'Appearance & Startup'],
            ['execution', 'Execution & Terminal'],
            ['agent', 'Agent & Routing'],
            ['storage', 'Storage & About'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              tab === id ? 'bg-violet-500/20 text-violet-300' : 'text-[#9898a6] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="max-w-2xl rounded-xl border border-white/10 bg-[#13131a] p-5 space-y-4">
        {tab === 'appearance' && (
          <>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">Theme</div>
                <div className="text-[11px] text-[#9898a6]">Dark-first developer interface</div>
              </div>
              <select
                value={settings.theme}
                onChange={(e) => void onUpdate({ theme: e.target.value as 'dark' | 'light' })}
                className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">First-run Onboarding</div>
                <div className="text-[11px] text-[#9898a6]">Re-open the guided setup wizard anytime</div>
              </div>
              <button
                onClick={onReopenOnboarding}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-white hover:bg-white/5"
              >
                Resume Onboarding
              </button>
            </div>
          </>
        )}

        {tab === 'execution' && (
          <>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">Execution Mode</div>
                <div className="text-[11px] text-[#9898a6]">Control whether Molly asks before running shell commands</div>
              </div>
              <select
                value={settings.executionMode}
                onChange={(e) => void onUpdate({ executionMode: e.target.value as ExecutionMode })}
                className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
              >
                <option value="ask_before_command">Mode A: Ask before each command</option>
                <option value="full_autonomous">Mode B: Full autonomous</option>
              </select>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">Terminal Shell</div>
                <div className="text-[11px] text-[#9898a6]">Windows shell used for commands</div>
              </div>
              <select
                value={settings.terminalShell}
                onChange={(e) => void onUpdate({ terminalShell: e.target.value as 'powershell' | 'cmd' })}
                className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
              >
                <option value="powershell">PowerShell</option>
                <option value="cmd">Command Prompt (cmd)</option>
              </select>
            </div>
          </>
        )}

        {tab === 'agent' && (
          <>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">Allow Paid Model Fallback</div>
                <div className="text-[11px] text-[#9898a6]">
                  When disabled, Molly will never silently route to a paid-only model
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.allowPaidFallback}
                onChange={(e) => void onUpdate({ allowPaidFallback: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-white">Max Agent Steps Per Turn</div>
                <div className="text-[11px] text-[#9898a6]">Prevents runaway tool loops</div>
              </div>
              <input
                type="number"
                min={1}
                max={50}
                value={settings.maxAgentSteps}
                onChange={(e) => void onUpdate({ maxAgentSteps: Number(e.target.value) || 25 })}
                className="w-20 rounded-lg border border-white/10 bg-[#0c0c10] px-2.5 py-1 text-xs text-white"
              />
            </div>
          </>
        )}

        {tab === 'storage' && appInfo && (
          <div className="space-y-2 text-xs text-[#9898a6]">
            <div>
              <span className="text-white font-medium">Molly Version:</span> {appInfo.version}
            </div>
            <div>
              <span className="text-white font-medium">Platform:</span> {appInfo.platform}
            </div>
            <div>
              <span className="text-white font-medium">App Data & SQLite DB:</span> {appInfo.userDataPath}
            </div>
            <div>
              <span className="text-white font-medium">Credential Encryption:</span> Electron safeStorage (Windows DPAPI)
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
