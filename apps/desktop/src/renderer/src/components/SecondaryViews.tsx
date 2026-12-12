import { useEffect, useState } from 'react';
import type { ArtifactRecord, ProjectRecord, ResearchFinding, SessionRecord } from '@molly/shared';
import { Archive, BookOpen, CheckCircle2, FolderOpen, FileText, History, Plus, Search, Trash2 } from 'lucide-react';

export function ProjectsView({
  projects,
  activeProjectPath,
  onOpenProject,
}: {
  projects: ProjectRecord[];
  activeProjectPath: string | null;
  onOpenProject: (path: string) => Promise<void>;
}) {
  const handleSelectFolder = async () => {
    const dir = await window.molly.selectWorkspaceFolder();
    if (dir) await onOpenProject(dir);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Projects</h1>
          <p className="text-xs text-[#9898a6]">Select or switch between local project workspaces.</p>
        </div>
        <button
          onClick={() => void handleSelectFolder()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 py-2 text-xs font-medium text-white"
        >
          <FolderOpen className="h-3.5 w-3.5" /> Open Folder
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {projects.map((p) => (
          <div
            key={p.id}
            className={`rounded-xl border p-4 space-y-2 ${
              activeProjectPath === p.path ? 'border-violet-500/60 bg-violet-500/10' : 'border-white/10 bg-[#13131a]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-white">{p.name}</div>
              <button
                onClick={() => void onOpenProject(p.path)}
                className="rounded-lg border border-white/15 px-2.5 py-1 text-xs text-white hover:bg-white/5"
              >
                {activeProjectPath === p.path ? 'Active' : 'Open'}
              </button>
            </div>
            <div className="text-[11px] text-[#9898a6] truncate">{p.path}</div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {p.languages.map((l) => (
                <span key={l} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[#9898a6]">
                  {l}
                </span>
              ))}
              {p.frameworks.map((f) => (
                <span key={f} className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300">
                  {f}
                </span>
              ))}
              {p.packageManager && (
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-[#9898a6]">{p.packageManager}</span>
              )}
            </div>
          </div>
        ))}
        {projects.length === 0 && (
          <div className="col-span-2 rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9898a6]">
            No projects opened yet. Click "Open Folder" to inspect a workspace.
          </div>
        )}
      </div>
    </div>
  );
}

export function ArtifactsView({ projectPath }: { projectPath: string | null }) {
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);

  useEffect(() => {
    void window.molly.listArtifacts(projectPath ?? undefined).then(setArtifacts);
  }, [projectPath]);

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-white">Artifacts</h1>
        <p className="text-xs text-[#9898a6]">
          Persistent, versioned implementation plans and verification records stored in .molly/.
        </p>
      </div>
      <div className="space-y-3">
        {artifacts.map((a) => (
          <div key={a.id} className="rounded-xl border border-white/10 bg-[#13131a] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-violet-400" />
                <span className="text-sm font-semibold text-white">{a.title}</span>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#9898a6]">v{a.version}</span>
                <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[10px] text-violet-300">{a.kind}</span>
              </div>
              <span className="text-xs text-emerald-400">{a.completionStatus}</span>
            </div>
            <div className="rounded-lg bg-[#0c0c10] p-2.5 text-xs text-[#9898a6]">
              <span className="text-white font-medium">Immutable Prompt:</span> {a.immutableOriginalPrompt}
            </div>
            <div className="text-[11px] text-[#9898a6]">
              Files Modified: {a.filesModified.length} • Checklist: {a.checklist.filter((c) => c.done).length}/
              {a.checklist.length}
            </div>
          </div>
        ))}
        {artifacts.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9898a6]">
            No artifacts created yet. Start an agent task in a workspace to generate one automatically.
          </div>
        )}
      </div>
    </div>
  );
}

export function ResearchView({ projectPath }: { projectPath: string | null }) {
  const [findings, setFindings] = useState<ResearchFinding[]>([]);
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('');
  const [claim, setClaim] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');

  const refresh = () => {
    void window.molly.listResearchFindings(projectPath ?? undefined).then(setFindings);
  };

  useEffect(() => {
    refresh();
  }, [projectPath]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectPath || !topic.trim() || !claim.trim() || !sourceUrl.trim()) return;
    await window.molly.addResearchFinding({
      projectPath,
      topic,
      claim,
      factType: 'confirmed_fact',
      sourceUrl,
      sourceTitle: sourceTitle || sourceUrl,
      sourceType: 'official_docs',
      relevantVersion: null,
      confidence: 'verified',
      linkedArtifactId: null,
    });
    setTopic('');
    setClaim('');
    setSourceUrl('');
    setSourceTitle('');
    refresh();
  };

  const filtered = findings.filter(
    (f) =>
      !query.trim() ||
      f.topic.toLowerCase().includes(query.toLowerCase()) ||
      f.claim.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Research Engine</h1>
          <p className="text-xs text-[#9898a6]">
            Traceable technical findings persisted in .molly/research/ with source citations.
          </p>
        </div>
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[#9898a6] absolute left-2.5 top-2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search findings..."
            className="rounded-lg border border-white/10 bg-[#13131a] pl-8 pr-3 py-1.5 text-xs text-white"
          />
        </div>
      </div>

      {projectPath && (
        <form onSubmit={(e) => void handleAdd(e)} className="rounded-xl border border-white/10 bg-[#13131a] p-4 space-y-3">
          <div className="text-xs font-medium text-white flex items-center gap-1.5">
            <Plus className="h-3.5 w-3.5 text-violet-400" /> Record Verified Finding
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic (e.g. Electron safeStorage)"
              className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
            />
            <input
              value={sourceTitle}
              onChange={(e) => setSourceTitle(e.target.value)}
              placeholder="Source Title"
              className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
            />
            <input
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://official-docs-url..."
              className="rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
            />
          </div>
          <div className="flex gap-2">
            <input
              value={claim}
              onChange={(e) => setClaim(e.target.value)}
              placeholder="Verified fact or finding..."
              className="flex-1 rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white"
            />
            <button type="submit" className="rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs text-white">
              Save Finding
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2.5">
        {filtered.map((f) => (
          <div key={f.id} className="rounded-xl border border-white/10 bg-[#13131a] p-4 space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-3.5 w-3.5 text-violet-400" />
                <span className="text-xs font-semibold text-white">{f.topic}</span>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">{f.factType}</span>
              </div>
              <span className="text-[11px] text-[#9898a6]">{new Date(f.dateAccessed).toLocaleDateString()}</span>
            </div>
            <p className="text-xs text-[#ececf1]">{f.claim}</p>
            <button
              onClick={() => void window.molly.openExternalUrl(f.sourceUrl)}
              className="text-[11px] text-violet-400 hover:underline"
            >
              {f.sourceTitle} ({f.sourceUrl})
            </button>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9898a6]">
            No research findings recorded yet.
          </div>
        )}
      </div>
    </div>
  );
}

export function HistoryView({
  sessions,
  onSelectSession,
  onRefresh,
}: {
  sessions: SessionRecord[];
  onSelectSession: (sessionId: string) => void;
  onRefresh: () => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = sessions.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return s.title.toLowerCase().includes(q) || s.originalPrompt.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="h-full overflow-y-auto bg-[#1e1e22] p-6 pt-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Session History</h1>
          <p className="text-xs text-[#9898a6]">Restore, continue, archive, or remove past Molly tasks.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sessions..."
            className="rounded-lg border border-white/10 bg-[#13131a] px-3 py-1.5 text-xs text-white"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#13131a] px-2.5 py-1.5 text-xs text-white"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="running">Running</option>
            <option value="interrupted">Interrupted</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="space-y-2.5">
        {filtered.map((s) => (
          <div key={s.id} className="rounded-xl border border-white/10 bg-[#13131a] p-4 flex items-center justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <History className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                <button
                  onClick={() => onSelectSession(s.id)}
                  className="text-sm font-medium text-white hover:text-violet-300 truncate text-left"
                >
                  {s.title}
                </button>
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[#9898a6]">{s.status}</span>
              </div>
              <div className="text-[11px] text-[#9898a6] truncate">
                {s.projectPath ?? 'No workspace'} • {s.selectedModelId ?? 'Auto model'} •{' '}
                {new Date(s.updatedAt).toLocaleString()}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => onSelectSession(s.id)}
                className="rounded-lg bg-violet-600/20 border border-violet-500/30 px-2.5 py-1 text-xs text-violet-300 hover:bg-violet-600/30"
              >
                Open
              </button>
              <button
                onClick={() => void window.molly.updateSession(s.id, { archived: !s.archived }).then(() => onRefresh())}
                className="rounded p-1.5 text-[#9898a6] hover:bg-white/10 hover:text-white"
                title="Archive"
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete session "${s.title}"?`)) {
                    void window.molly.deleteSession(s.id).then(() => onRefresh());
                  }
                }}
                className="rounded p-1.5 text-[#9898a6] hover:bg-rose-500/20 hover:text-rose-400"
                title="Delete"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9898a6]">
            No matching sessions found.
          </div>
        )}
      </div>
    </div>
  );
}
