import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  ApprovalRequest,
  ArtifactRecord,
  ExecutionMode,
  MessageRecord,
  ModelInfo,
  NavSection,
  ProjectRecord,
  ProviderCatalogEntry,
  ProviderConfigRecord,
  ResearchFinding,
  SessionRecord,
  VerificationResultRecord,
  WorkspaceInspection,
} from '@molly/shared';
import {
  Activity,
  BookOpen,
  Cpu,
  FileText,
  FolderGit2,
  History,
  MessageSquareCode,
  Plus,
  Settings as SettingsIcon,
  Sparkles,
} from 'lucide-react';
import { OnboardingWizard } from './components/OnboardingWizard';
import { AgentWorkspace } from './components/AgentWorkspace';
import { ProvidersView } from './components/ProvidersView';
import { UsageView } from './components/UsageView';
import { SettingsView } from './components/SettingsView';
import { ArtifactsView, HistoryView, ProjectsView, ResearchView } from './components/SecondaryViews';

const PRIMARY_NAV: Array<{ id: NavSection; label: string; icon: typeof MessageSquareCode }> = [
  { id: 'agent', label: 'Agent', icon: MessageSquareCode },
  { id: 'projects', label: 'Projects', icon: FolderGit2 },
  { id: 'artifacts', label: 'Artifacts', icon: FileText },
  { id: 'research', label: 'Research', icon: BookOpen },
  { id: 'history', label: 'History', icon: History },
];

const UTILITY_NAV: Array<{ id: NavSection; label: string; icon: typeof Cpu }> = [
  { id: 'providers', label: 'Providers & Models', icon: Cpu },
  { id: 'usage', label: 'Usage', icon: Activity },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export function App() {
  const [nav, setNav] = useState<NavSection>('agent');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [catalog, setCatalog] = useState<ProviderCatalogEntry[]>([]);
  const [configs, setConfigs] = useState<ProviderConfigRecord[]>([]);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectPath, setActiveProjectPath] = useState<string | null>(null);
  const [inspection, setInspection] = useState<WorkspaceInspection | null>(null);

  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [activeSession, setActiveSession] = useState<SessionRecord | null>(null);
  const activeSessionIdRef = useRef<string | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [pendingApprovals, setPendingApprovals] = useState<ApprovalRequest[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);
  const [researchFindings, setResearchFindings] = useState<ResearchFinding[]>([]);
  const [verificationResults, setVerificationResults] = useState<VerificationResultRecord[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    activeSessionIdRef.current = activeSession?.id ?? null;
  }, [activeSession?.id]);

  const refreshAll = useCallback(async () => {
    const [s, cat, cfgs, mods, projs, sess] = await Promise.all([
      window.molly.getSettings(),
      window.molly.getProviderCatalog(),
      window.molly.listProviderConfigs(),
      window.molly.listModels(),
      window.molly.listProjects(),
      window.molly.listSessions(),
    ]);
    setSettings(s);
    setShowOnboarding(!s.onboardingCompleted);
    setCatalog(cat);
    setConfigs(cfgs);
    setModels(mods);
    setProjects(projs);
    setSessions(sess);

    document.documentElement.classList.toggle('light', s.theme === 'light');
    document.documentElement.classList.toggle('dark', s.theme !== 'light');

    const projPath = s.defaultWorkspacePath ?? projs[0]?.path ?? null;
    if (projPath) {
      setActiveProjectPath(projPath);
      const [insp, arts, res, ver] = await Promise.all([
        window.molly.inspectWorkspace(projPath).catch(() => null),
        window.molly.listArtifacts(projPath),
        window.molly.listResearchFindings(projPath),
        window.molly.listVerificationResults(projPath),
      ]);
      setInspection(insp);
      setArtifacts(arts);
      setResearchFindings(res);
      setVerificationResults(ver);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const loadSession = useCallback(async (sessionId: string) => {
    const data = await window.molly.getSession(sessionId);
    if (!data) return;
    activeSessionIdRef.current = data.session.id;
    setActiveSession(data.session);
    setMessages(data.messages);
    const approvals = await window.molly.getPendingApprovals(sessionId);
    setPendingApprovals(approvals);
  }, []);

  useEffect(() => {
    const unsub = window.molly.onAgentEvent((ev) => {
      if (ev.type === 'token') {
        if (activeSessionIdRef.current === ev.sessionId) {
          setStreamingText((prev) => prev + String(ev.payload.text ?? ''));
        }
      } else if (ev.type === 'approval_required') {
        if (activeSessionIdRef.current === ev.sessionId) {
          const req = ev.payload.request as ApprovalRequest;
          setPendingApprovals((prev) => [...prev, req]);
        }
      } else if (ev.type === 'done' || ev.type === 'error' || ev.type === 'tool_end' || ev.type === 'status') {
        if (ev.type === 'done' || ev.type === 'error') {
          setStreamingText('');
        }
        if (activeSessionIdRef.current === ev.sessionId) {
          void loadSession(ev.sessionId);
        }
        void window.molly.listSessions().then(setSessions);
        if (activeProjectPath) {
          void window.molly.listArtifacts(activeProjectPath).then(setArtifacts);
          void window.molly.listResearchFindings(activeProjectPath).then(setResearchFindings);
        }
      }
    });
    return unsub;
  }, [activeProjectPath, loadSession]);

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    const updated = await window.molly.updateSettings(patch);
    setSettings(updated);
    document.documentElement.classList.toggle('light', updated.theme === 'light');
    document.documentElement.classList.toggle('dark', updated.theme !== 'light');
  };

  const handleOpenProject = async (folderPath: string) => {
    const res = await window.molly.openProject(folderPath);
    setActiveProjectPath(res.project.path);
    setInspection(res.inspection);
    await refreshAll();
  };

  const handleSendMessage = async (text: string, modelId?: string) => {
    let sess = activeSession;
    if (!sess) {
      sess = await window.molly.createSession({
        projectPath: activeProjectPath,
        originalPrompt: text,
        modelId: modelId ?? settings?.defaultModelId ?? null,
      });
      activeSessionIdRef.current = sess.id;
      setActiveSession(sess);
      setSessions((prev) => [sess!, ...prev]);
    }

    // Optimistically show user message & running status immediately
    const optimisticUserMsg: MessageRecord = {
      id: `local-${Date.now()}`,
      sessionId: sess.id,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setActiveSession((prev) => (prev ? { ...prev, status: 'running' } : prev));
    setStreamingText('');

    try {
      await window.molly.runAgentTurn({
        sessionId: sess.id,
        userMessage: text,
        modelId: modelId || undefined,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setNotice(msg);
      setTimeout(() => setNotice(null), 5000);
    } finally {
      await loadSession(sess.id);
      void window.molly.listSessions().then(setSessions);
    }
  };

  const handleResolveApproval = async (id: string, decision: 'approve' | 'deny') => {
    await window.molly.resolveApproval(id, decision);
    setPendingApprovals((prev) => prev.filter((a) => a.id !== id));
  };

  const handleSetExecutionMode = async (mode: ExecutionMode) => {
    const updated = await window.molly.setExecutionMode(mode);
    setSettings(updated);
  };

  const handleRunVerification = async (kind: 'vitest' | 'build') => {
    if (!activeProjectPath) return;
    setNotice(`Running ${kind} verification...`);
    const res = await window.molly.runVerification({
      projectPath: activeProjectPath,
      sessionId: activeSession?.id,
      kind,
    });
    setVerificationResults((prev) => [res, ...prev]);
    setNotice(res.summary);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleCreateCheckpoint = async () => {
    if (!activeProjectPath) return;
    const cp = await window.molly.createGitCheckpoint(activeProjectPath, activeSession?.title ?? 'manual');
    setNotice(cp.message);
    setTimeout(() => setNotice(null), 4000);
  };

  if (!settings) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#1e1e22] text-xs text-[#9a9aa6]">
        Initializing Molly...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#1e1e22] text-[#ededf0]">
      {showOnboarding && (
        <OnboardingWizard
          catalog={catalog}
          settings={settings}
          onComplete={async (patch) => {
            await handleUpdateSettings(patch);
            setShowOnboarding(false);
          }}
          onSkip={async () => {
            await handleUpdateSettings({ onboardingCompleted: true });
            setShowOnboarding(false);
          }}
          onProviderSaved={refreshAll}
          onWorkspaceSelected={handleOpenProject}
        />
      )}

      {/* Claude/Codex Unified Sidebar */}
      <nav className="w-60 shrink-0 border-r border-white/[0.06] bg-[#17171a] flex flex-col justify-between select-none">
        {/* Top Window Drag Region + Brand */}
        <div className="flex-1 flex flex-col min-h-0">
          <div
            className="flex h-9 items-center gap-2 px-3.5"
            style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
          >
            <div className="flex h-5 w-5 items-center justify-center rounded bg-gradient-to-br from-violet-500 to-purple-700 text-white">
              <Sparkles className="h-3 w-3" />
            </div>
            <span className="text-[13px] font-semibold tracking-tight text-white">Molly</span>
          </div>

          <div className="px-2.5 pt-1 pb-2">
            <button
              onClick={() => {
                activeSessionIdRef.current = null;
                setActiveSession(null);
                setMessages([]);
                setStreamingText('');
                setNav('agent');
              }}
              className="w-full flex items-center gap-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] px-2.5 py-1.5 text-xs font-medium text-[#ededf0] transition-colors"
            >
              <Plus className="h-3.5 w-3.5 text-violet-400" /> New task
            </button>
          </div>

          {/* Primary Nav */}
          <div className="px-2.5 space-y-0.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setNav(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    active ? 'bg-white/[0.08] text-white' : 'text-[#9a9aa6] hover:bg-white/[0.04] hover:text-[#ededf0]'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-violet-400' : 'text-[#7c7c88]'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Chats & Tasks List */}
          <div className="flex-1 flex flex-col min-h-0 mt-3 pt-2.5 px-2.5 border-t border-white/[0.06]">
            <div className="px-2 pb-1.5 text-[11px] font-medium text-[#6f6f7b]">Chats and tasks</div>
            <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
              {sessions.slice(0, 30).map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    void loadSession(s.id);
                    setNav('agent');
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    activeSession?.id === s.id && nav === 'agent'
                      ? 'bg-white/[0.08] text-white'
                      : 'text-[#9a9aa6] hover:bg-white/[0.04] hover:text-[#ededf0]'
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  {s.status === 'running' && (
                    <span className="h-1.5 w-1.5 rounded-full bg-violet-400 animate-pulse shrink-0" />
                  )}
                </button>
              ))}
              {sessions.length === 0 && (
                <div className="px-2 py-2 text-[11px] text-[#6f6f7b]">No tasks yet</div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Utility Links + Status */}
        <div className="border-t border-white/[0.06] p-2.5 space-y-0.5">
          {notice && (
            <div className="mb-1.5 rounded-lg bg-violet-500/15 px-2.5 py-1.5 text-[11px] text-violet-200">{notice}</div>
          )}
          {UTILITY_NAV.map((item) => {
            const Icon = item.icon;
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setNav(item.id)}
                className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                  active ? 'bg-white/[0.08] text-white' : 'text-[#9a9aa6] hover:bg-white/[0.04] hover:text-[#ededf0]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-violet-400' : 'text-[#7c7c88]'}`} />
                  {item.label}
                </span>
                {item.id === 'providers' && (
                  <span className="text-[10.5px] text-[#6f6f7b]">
                    {configs.length > 0 ? `${configs.length} key${configs.length > 1 ? 's' : ''}` : 'Setup'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Content */}
      <div className="flex-1 min-w-0 h-full overflow-hidden">
        {nav === 'agent' && (
          <AgentWorkspace
            settings={settings}
            activeProjectPath={activeProjectPath}
            inspection={inspection}
            activeSession={activeSession}
            messages={messages}
            streamingText={streamingText}
            models={models}
            pendingApprovals={pendingApprovals}
            artifacts={artifacts}
            researchFindings={researchFindings}
            verificationResults={verificationResults}
            onOpenProject={handleOpenProject}
            onOpenProviders={() => setNav('providers')}
            onSendMessage={handleSendMessage}
            onCancelRun={async () => {
              if (activeSession) await window.molly.cancelAgentRun(activeSession.id);
            }}
            onResolveApproval={handleResolveApproval}
            onSetExecutionMode={handleSetExecutionMode}
            onRunVerification={handleRunVerification}
            onCreateCheckpoint={handleCreateCheckpoint}
          />
        )}
        {nav === 'projects' && (
          <ProjectsView projects={projects} activeProjectPath={activeProjectPath} onOpenProject={handleOpenProject} />
        )}
        {nav === 'artifacts' && <ArtifactsView projectPath={activeProjectPath} />}
        {nav === 'research' && <ResearchView projectPath={activeProjectPath} />}
        {nav === 'history' && (
          <HistoryView
            sessions={sessions}
            onSelectSession={(id) => {
              void loadSession(id);
              setNav('agent');
            }}
            onRefresh={refreshAll}
          />
        )}
        {nav === 'providers' && (
          <ProvidersView
            catalog={catalog}
            configs={configs}
            models={models}
            settings={settings}
            onRefresh={refreshAll}
            onUpdateSettings={handleUpdateSettings}
          />
        )}
        {nav === 'usage' && <UsageView />}
        {nav === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdate={handleUpdateSettings}
            onReopenOnboarding={() => setShowOnboarding(true)}
          />
        )}
      </div>
    </div>
  );
}
