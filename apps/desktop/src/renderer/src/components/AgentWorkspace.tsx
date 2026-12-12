import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  AppSettings,
  ApprovalRequest,
  ArtifactRecord,
  ExecutionMode,
  MessageRecord,
  ModelInfo,
  ResearchFinding,
  SessionRecord,
  VerificationResultRecord,
  WorkspaceInspection,
} from '@molly/shared';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  FolderOpen,
  GitBranch,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal as TerminalIcon,
  Wrench,
  X,
} from 'lucide-react';
import { MonacoWorkspace } from './MonacoWorkspace';
import { IntegratedTerminal } from './IntegratedTerminal';

interface AgentWorkspaceProps {
  settings: AppSettings;
  activeProjectPath: string | null;
  inspection: WorkspaceInspection | null;
  activeSession: SessionRecord | null;
  messages: MessageRecord[];
  streamingText: string;
  models: ModelInfo[];
  pendingApprovals: ApprovalRequest[];
  artifacts: ArtifactRecord[];
  researchFindings: ResearchFinding[];
  verificationResults: VerificationResultRecord[];
  onOpenProject: (path: string) => Promise<void>;
  onOpenProviders: () => void;
  onSendMessage: (text: string, modelId?: string) => Promise<void>;
  onCancelRun: () => Promise<void>;
  onResolveApproval: (id: string, decision: 'approve' | 'deny') => Promise<void>;
  onSetExecutionMode: (mode: ExecutionMode) => Promise<void>;
  onRunVerification: (kind: 'vitest' | 'build') => Promise<void>;
  onCreateCheckpoint: () => Promise<void>;
}

const QUICK_PROMPTS = [
  'Inspect this workspace and summarize its architecture',
  'Create an implementation plan and checklist for a new feature',
  'Run the test suite and diagnose any failures',
  'Check git status and review recent changes',
];

function CodeBlock({ className, children }: { className?: string; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || '');
  const lang = match?.[1] ?? 'text';
  const raw = String(children).replace(/\n$/, '');

  if (!className) {
    return <code>{children}</code>;
  }

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-[#141417]">
      <div className="flex items-center justify-between border-b border-white/[0.06] bg-[#1a1a1f] px-3 py-1.5 text-[11px] text-[#9a9aa6]">
        <span className="font-mono lowercase">{lang}</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(raw);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="inline-flex items-center gap-1 text-[#9a9aa6] hover:text-white transition-colors"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[12.5px] leading-relaxed font-mono text-[#e4e4ea]">
        <code>{raw}</code>
      </pre>
    </div>
  );
}

export function AgentWorkspace({
  settings,
  activeProjectPath,
  inspection,
  activeSession,
  messages,
  streamingText,
  models,
  pendingApprovals,
  artifacts,
  researchFindings,
  verificationResults,
  onOpenProject,
  onOpenProviders,
  onSendMessage,
  onCancelRun,
  onResolveApproval,
  onSetExecutionMode,
  onRunVerification,
  onCreateCheckpoint,
}: AgentWorkspaceProps) {
  const [rightOpen, setRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<'artifact' | 'files' | 'checks'>('artifact');
  const [centerTab, setCenterTab] = useState<'chat' | 'editor' | 'terminal'>('chat');
  const [promptInput, setPromptInput] = useState('');
  const [selectedModelId, setSelectedModelId] = useState<string>(
    activeSession?.selectedModelId ?? settings.defaultModelId ?? '',
  );
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeSession?.selectedModelId) {
      setSelectedModelId(activeSession.selectedModelId);
    } else if (settings.defaultModelId) {
      setSelectedModelId(settings.defaultModelId);
    }
  }, [activeSession?.selectedModelId, settings.defaultModelId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText, pendingApprovals.length]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = promptInput.trim();
    if (!text) return;
    setPromptInput('');
    await onSendMessage(text, selectedModelId || undefined);
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const activeArtifact = artifacts.find((a) => a.id === activeSession?.artifactId) ?? artifacts[0] ?? null;
  const isRunning = activeSession?.status === 'running' || activeSession?.status === 'awaiting_approval';
  const isEmpty = messages.length === 0 && !streamingText;

  return (
    <div className="flex h-full overflow-hidden bg-[#1e1e22]">
      {/* CENTER WORKSPACE */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Clean Header Bar (with padding-right for Windows titleBarOverlay controls) */}
        <header
          className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.06] px-4 pr-36 bg-[#17171a]"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        >
          <div className="flex items-center gap-3 min-w-0" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
            <div className="inline-flex items-center rounded-lg bg-[#17171a] p-0.5 border border-white/[0.06]">
              <button
                onClick={() => setCenterTab('chat')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  centerTab === 'chat' ? 'bg-[#2a2a30] text-white' : 'text-[#9a9aa6] hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" /> Chat
              </button>
              <button
                onClick={() => setCenterTab('editor')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  centerTab === 'editor' ? 'bg-[#2a2a30] text-white' : 'text-[#9a9aa6] hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" /> Code
              </button>
              <button
                onClick={() => setCenterTab('terminal')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  centerTab === 'terminal' ? 'bg-[#2a2a30] text-white' : 'text-[#9a9aa6] hover:text-white'
                }`}
              >
                <TerminalIcon className="h-3.5 w-3.5" /> Terminal
              </button>
            </div>

            {activeProjectPath ? (
              <button
                onClick={() => void window.molly.selectWorkspaceFolder().then((d) => (d ? onOpenProject(d) : undefined))}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-[#9a9aa6] hover:bg-white/[0.05] hover:text-white truncate max-w-xs transition-colors"
                title={activeProjectPath}
              >
                <FolderOpen className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                <span className="truncate font-medium text-[#ededf0]">{inspection?.name ?? activeProjectPath}</span>
                {inspection?.hasGit && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#9a9aa6]">
                    <GitBranch className="h-3 w-3" /> {inspection.gitBranch ?? 'git'}
                  </span>
                )}
              </button>
            ) : (
              <button
                onClick={() => void window.molly.selectWorkspaceFolder().then((d) => (d ? onOpenProject(d) : undefined))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-white/15 px-2.5 py-1 text-xs text-[#9a9aa6] hover:border-violet-400/50 hover:text-white transition-colors"
              >
                <FolderOpen className="h-3.5 w-3.5" /> Select folder
              </button>
            )}
          </div>

          <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
            <button
              onClick={() =>
                void onSetExecutionMode(
                  settings.executionMode === 'ask_before_command' ? 'full_autonomous' : 'ask_before_command',
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                settings.executionMode === 'ask_before_command'
                  ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-300 border border-amber-500/20'
              }`}
              title="Toggle execution mode"
            >
              {settings.executionMode === 'ask_before_command' ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" /> Ask before command
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" /> Autonomous
                </>
              )}
            </button>

            <button
              onClick={() => setRightOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors ${
                rightOpen ? 'bg-white/[0.08] text-white' : 'text-[#9a9aa6] hover:bg-white/[0.05] hover:text-white'
              }`}
              title="Toggle Task Inspector"
            >
              {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              <span className="hidden md:inline text-[11px]">Inspector</span>
            </button>
          </div>
        </header>

        {/* TAB: MONACO EDITOR */}
        {centerTab === 'editor' && (
          <div className="flex-1 min-h-0">
            <MonacoWorkspace workspacePath={activeProjectPath} theme={settings.theme} />
          </div>
        )}

        {/* TAB: INTEGRATED TERMINAL */}
        {centerTab === 'terminal' && (
          <div className="flex-1 min-h-0">
            <IntegratedTerminal cwd={activeProjectPath} />
          </div>
        )}

        {/* TAB: CONVERSATION */}
        {centerTab === 'chat' && (
          <div className="flex-1 flex flex-col min-h-0">
            {isEmpty ? (
              /* Claude-inspired centered empty state */
              <div className="flex-1 flex flex-col items-center justify-center px-6 pb-12">
                <div className="w-full max-w-2xl space-y-6">
                  <div className="flex items-center justify-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-purple-600/25 border border-violet-400/25 text-violet-300">
                      <Sparkles className="h-4.5 w-4.5" />
                    </div>
                    <h1 className="font-display text-3xl font-normal text-[#f2f2f5]">What would you like to build?</h1>
                  </div>

                  {/* Centered Composer */}
                  <form
                    onSubmit={(e) => void handleSubmit(e)}
                    className="rounded-2xl bg-[#27272c] border border-white/[0.08] shadow-2xl p-3 space-y-2.5 focus-within:border-violet-500/50 transition-colors"
                  >
                    <textarea
                      rows={3}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSubmit();
                        }
                      }}
                      placeholder={
                        activeProjectPath
                          ? `Ask Molly to inspect, plan, edit, or test in ${inspection?.name ?? 'your workspace'}...`
                          : 'Describe a coding task or select a project folder...'
                      }
                      className="w-full resize-none bg-transparent px-1.5 py-1 text-[13.5px] text-white placeholder:text-[#7c7c88] focus:outline-none"
                    />
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
                        <select
                          value={selectedModelId}
                          onChange={(e) => setSelectedModelId(e.target.value)}
                          className="max-w-[260px] rounded-lg bg-[#1e1e22] border border-white/[0.08] px-2.5 py-1 text-[11.5px] text-[#d4d4dc] focus:outline-none"
                        >
                          <option value="">Auto-route (Available Models)</option>
                          {models
                            .filter((m) => m.enabled && m.availabilityStatus === 'available')
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({m.freeTierEligibility === 'free_tier' ? 'Free' : m.freeTierEligibility === 'paid_only' ? 'Paid' : m.providerId})
                              </option>
                            ))}
                        </select>
                        {models.filter((m) => m.enabled && m.availabilityStatus === 'available').length === 0 && (
                          <button
                            type="button"
                            onClick={onOpenProviders}
                            className="text-[11px] text-amber-300 hover:underline"
                          >
                            Connect a provider key
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={!promptInput.trim()}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-white/[0.06] disabled:text-[#6f6f7b] text-white transition-colors"
                        title="Send"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                    </div>
                  </form>

                  {/* Subtle quick-start chips */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        onClick={() => setPromptInput(q)}
                        className="rounded-xl border border-white/[0.07] bg-[#242429] hover:bg-[#2b2b31] px-3 py-1.5 text-[11.5px] text-[#b4b4c0] hover:text-white transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* Active Conversation Stream */
              <>
                <div className="flex-1 overflow-y-auto px-6 py-6">
                  <div className="mx-auto max-w-3xl space-y-6">
                    {messages.map((m) => {
                      if (m.role === 'user') {
                        return (
                          <div key={m.id} className="flex justify-end">
                            <div className="group relative max-w-[82%] rounded-2xl bg-[#2c2c33] px-4 py-2.5 text-[13.5px] leading-relaxed text-[#f2f2f5] shadow-sm">
                              <div className="whitespace-pre-wrap">{m.content}</div>
                            </div>
                          </div>
                        );
                      }

                      if (m.role === 'system') {
                        return (
                          <div
                            key={m.id}
                            className="rounded-xl border border-amber-500/20 bg-amber-500/[0.07] px-3.5 py-2 text-xs text-amber-200"
                          >
                            {m.content}
                          </div>
                        );
                      }

                      return (
                        <div key={m.id} className="space-y-2.5">
                          {m.content && (
                            <div className="prose-molly text-[13.5px] text-[#e6e6ec]">
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                  code: ({ className, children }) => (
                                    <CodeBlock className={className}>{children}</CodeBlock>
                                  ),
                                }}
                              >
                                {m.content}
                              </ReactMarkdown>
                            </div>
                          )}

                          {m.toolCalls && m.toolCalls.length > 0 && (
                            <div className="space-y-1.5 border-l-2 border-violet-500/30 pl-3">
                              {m.toolCalls.map((tc) => {
                                const open = expandedTools[tc.id] ?? false;
                                return (
                                  <div key={tc.id} className="rounded-lg bg-[#17171a] border border-white/[0.06] text-xs">
                                    <button
                                      onClick={() => setExpandedTools((prev) => ({ ...prev, [tc.id]: !open }))}
                                      className="w-full flex items-center justify-between px-3 py-1.5 text-left"
                                    >
                                      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
                                        <Wrench className="h-3.5 w-3.5 text-violet-400" />
                                        <span className="font-mono text-[#ededf0]">{tc.toolName}</span>
                                        <span
                                          className={`text-[10.5px] ${
                                            tc.status === 'completed' ? 'text-emerald-400' : 'text-rose-400'
                                          }`}
                                        >
                                          {tc.status}
                                        </span>
                                        {tc.durationMs !== undefined && (
                                          <span className="text-[10.5px] text-[#6f6f7b]">{tc.durationMs}ms</span>
                                        )}
                                      </div>
                                      {open ? (
                                        <ChevronDown className="h-3.5 w-3.5 text-[#9a9aa6]" />
                                      ) : (
                                        <ChevronRight className="h-3.5 w-3.5 text-[#9a9aa6]" />
                                      )}
                                    </button>
                                    {open && (
                                      <div className="border-t border-white/[0.06] p-3 font-mono text-[11px] text-[#9a9aa6] whitespace-pre-wrap overflow-x-auto">
                                        {tc.error ? `Error: ${tc.error}` : tc.output || '(empty output)'}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="flex items-center gap-3 text-[11px] text-[#6f6f7b]">
                            {m.modelId && <span>{m.modelId}</span>}
                            <span>{new Date(m.createdAt).toLocaleTimeString()}</span>
                            {m.content && (
                              <button
                                onClick={() => handleCopy(m.id, m.content)}
                                className="inline-flex items-center gap-1 hover:text-white transition-colors"
                              >
                                {copiedId === m.id ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {isRunning && !streamingText && (
                      <div className="flex items-center gap-2 text-xs text-[#9a9aa6]">
                        <span className="h-2 w-2 rounded-full bg-violet-400 animate-pulse" />
                        <span>Molly is thinking...</span>
                      </div>
                    )}

                    {streamingText && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-medium text-violet-400">Molly is responding...</div>
                        <div className="prose-molly text-[13.5px] text-[#e6e6ec]">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              code: ({ className, children }) => (
                                <CodeBlock className={className}>{children}</CodeBlock>
                              ),
                            }}
                          >
                            {streamingText}
                          </ReactMarkdown>
                        </div>
                      </div>
                    )}

                    {pendingApprovals.map((req) => (
                      <div
                        key={req.id}
                        className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4 space-y-2.5"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                          <ShieldAlert className="h-4 w-4" /> Command Approval Required
                        </div>
                        <div className="rounded-lg bg-[#141417] p-2.5 font-mono text-xs text-white">{req.command}</div>
                        <div className="grid grid-cols-2 gap-2 text-[11px] text-[#9a9aa6]">
                          <div>
                            <span className="text-[#ededf0]">Working Dir:</span> {req.cwd}
                          </div>
                          <div>
                            <span className="text-[#ededf0]">Reason:</span> {req.reason}
                          </div>
                        </div>
                        <div className="text-[11px] text-[#9a9aa6]">
                          <span className="text-[#ededf0]">Expected Effect:</span> {req.expectedEffect}
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            onClick={() => void onResolveApproval(req.id, 'deny')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/15"
                          >
                            <X className="h-3.5 w-3.5" /> Deny
                          </button>
                          <button
                            onClick={() => void onResolveApproval(req.id, 'approve')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-medium text-white"
                          >
                            <Check className="h-3.5 w-3.5" /> Approve & Run
                          </button>
                        </div>
                      </div>
                    ))}
                    <div ref={bottomRef} />
                  </div>
                </div>

                {/* Bottom Floating Composer */}
                <div className="px-6 pb-4 pt-2">
                  <form
                    onSubmit={(e) => void handleSubmit(e)}
                    className="mx-auto max-w-3xl rounded-2xl bg-[#27272c] border border-white/[0.08] shadow-xl p-2.5 space-y-2 focus-within:border-violet-500/50 transition-colors"
                  >
                    <textarea
                      rows={2}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSubmit();
                        }
                      }}
                      placeholder="Reply to Molly..."
                      className="w-full resize-none bg-transparent px-1.5 py-0.5 text-[13.5px] text-white placeholder:text-[#7c7c88] focus:outline-none"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={selectedModelId}
                        onChange={(e) => setSelectedModelId(e.target.value)}
                        className="max-w-[230px] rounded-lg bg-[#1e1e22] border border-white/[0.08] px-2.5 py-1 text-[11.5px] text-[#d4d4dc] focus:outline-none"
                      >
                        <option value="">Auto-route (Available Models)</option>
                        {models
                          .filter((m) => m.enabled && m.availabilityStatus === 'available')
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({m.freeTierEligibility === 'free_tier' ? 'Free' : m.freeTierEligibility === 'paid_only' ? 'Paid' : m.providerId})
                            </option>
                          ))}
                      </select>
                      <div className="flex items-center gap-2" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
                        {isRunning && (
                          <button
                            type="button"
                            onClick={() => void onCancelRun()}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/25"
                          >
                            <Square className="h-3 w-3" /> Stop
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={!promptInput.trim() || isRunning}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-500 disabled:bg-white/[0.06] disabled:text-[#6f6f7b] text-white transition-colors"
                          title="Send"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      {/* RIGHT INSPECTOR DRAWER */}
      {rightOpen && (
        <aside className="w-80 shrink-0 border-l border-white/[0.06] bg-[#19191d] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2.5">
            <div className="flex gap-1">
              {(
                [
                  ['artifact', 'Artifact'],
                  ['files', 'Files'],
                  ['checks', 'Checks'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setRightTab(id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    rightTab === id ? 'bg-white/[0.08] text-white' : 'text-[#9a9aa6] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {activeProjectPath && (
              <button
                onClick={() => void onCreateCheckpoint()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-violet-300 hover:bg-violet-500/15"
                title="Create Git checkpoint"
              >
                <GitBranch className="h-3 w-3" /> Savepoint
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {rightTab === 'artifact' && (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9a9aa6]">
                    <FileText className="h-3.5 w-3.5 text-violet-400" /> Implementation Artifact
                  </div>
                  {activeArtifact ? (
                    <div className="space-y-2 pt-1">
                      <div className="text-sm font-medium text-white">{activeArtifact.title}</div>
                      <div className="text-[11px] text-[#9a9aa6]">
                        v{activeArtifact.version} • {activeArtifact.completionStatus}
                      </div>
                      <div className="rounded-lg bg-[#141417] p-2.5 text-[11.5px] text-[#b4b4c0]">
                        {activeArtifact.immutableOriginalPrompt}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#6f6f7b]">
                      An artifact is created automatically when Molly starts a task in a workspace.
                    </p>
                  )}
                </div>

                <div className="border-t border-white/[0.06] pt-4 space-y-1.5">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[#9a9aa6]">
                    Research Findings ({researchFindings.length})
                  </div>
                  {researchFindings.length > 0 ? (
                    researchFindings.slice(0, 5).map((r) => (
                      <div key={r.id} className="text-xs text-[#d4d4dc] py-0.5">
                        • {r.topic}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[#6f6f7b]">No findings recorded for this project.</p>
                  )}
                </div>
              </>
            )}

            {rightTab === 'files' && (
              <div className="space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-[#9a9aa6]">
                  Changed Files ({activeSession?.changedFiles.length ?? 0})
                </div>
                {activeSession?.changedFiles && activeSession.changedFiles.length > 0 ? (
                  <ul className="space-y-1 text-xs text-[#d4d4dc] font-mono">
                    {activeSession.changedFiles.map((f) => (
                      <li key={f} className="truncate rounded bg-[#141417] px-2.5 py-1.5">
                        {f}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-[#6f6f7b]">No files modified in this session.</p>
                )}
              </div>
            )}

            {rightTab === 'checks' && (
              <div className="space-y-3">
                {activeProjectPath && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => void onRunVerification('vitest')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25252a] hover:bg-[#2e2e34] px-3 py-2 text-xs text-white transition-colors"
                    >
                      <Play className="h-3.5 w-3.5 text-violet-400" /> Run Tests
                    </button>
                    <button
                      onClick={() => void onRunVerification('build')}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#25252a] hover:bg-[#2e2e34] px-3 py-2 text-xs text-white transition-colors"
                    >
                      <Play className="h-3.5 w-3.5 text-violet-400" /> Run Build
                    </button>
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[#9a9aa6]">
                    Verification History
                  </div>
                  {verificationResults.map((v) => (
                    <div key={v.id} className="rounded-lg bg-[#141417] p-2.5 space-y-1">
                      <div className={`text-xs font-medium ${v.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {v.summary}
                      </div>
                      <div className="text-[11px] font-mono text-[#6f6f7b] truncate">{v.command}</div>
                    </div>
                  ))}
                  {verificationResults.length === 0 && (
                    <p className="text-xs text-[#6f6f7b]">No verification runs recorded yet.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
