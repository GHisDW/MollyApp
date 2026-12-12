import { useEffect, useState } from 'react';
import Editor from '@monaco-editor/react';
import { FileCode2, Folder, Save } from 'lucide-react';

interface MonacoWorkspaceProps {
  workspacePath: string | null;
  theme: 'dark' | 'light';
}

export function MonacoWorkspace({ workspacePath, theme }: MonacoWorkspaceProps) {
  const [entries, setEntries] = useState<Array<{ name: string; path: string; type: 'file' | 'directory' }>>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [content, setContent] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!workspacePath) return;
    void window.molly.listDirectory(workspacePath).then(setEntries).catch(() => setEntries([]));
  }, [workspacePath]);

  const openFile = async (filePath: string) => {
    if (!workspacePath) return;
    try {
      const res = await window.molly.readWorkspaceFile(filePath, workspacePath);
      setActiveFile(res.path);
      setContent(res.content);
      setDirty(false);
      setStatus(null);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSave = async () => {
    if (!workspacePath || !activeFile) return;
    await window.molly.writeWorkspaceFile(activeFile, content, workspacePath);
    setDirty(false);
    setStatus('Saved');
  };

  if (!workspacePath) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-[#9898a6]">
        Open a project workspace to inspect and edit files in Monaco Editor.
      </div>
    );
  }

  const ext = activeFile?.split('.').pop()?.toLowerCase() ?? 'plaintext';
  const langMap: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    css: 'css',
    html: 'html',
    py: 'python',
    yml: 'yaml',
    yaml: 'yaml',
  };

  return (
    <div className="flex h-full overflow-hidden">
      <div className="w-56 border-r border-white/10 bg-[#111118] overflow-y-auto p-2 space-y-0.5">
        <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-[#9898a6]">Files</div>
        {entries.map((entry) => (
          <button
            key={entry.path}
            onClick={() => {
              if (entry.type === 'directory') {
                void window.molly.listDirectory(entry.path).then(setEntries);
              } else {
                void openFile(entry.path);
              }
            }}
            className={`w-full flex items-center gap-2 rounded px-2 py-1 text-left text-xs truncate ${
              activeFile === entry.path ? 'bg-violet-500/20 text-white' : 'text-[#9898a6] hover:bg-white/5 hover:text-white'
            }`}
          >
            {entry.type === 'directory' ? (
              <Folder className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            )}
            <span className="truncate">{entry.name}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 bg-[#13131a]">
          <span className="text-xs text-[#9898a6] truncate">{activeFile ?? 'Select a file'}</span>
          <div className="flex items-center gap-2">
            {status && <span className="text-[11px] text-emerald-400">{status}</span>}
            {activeFile && (
              <button
                onClick={() => void handleSave()}
                disabled={!dirty}
                className="inline-flex items-center gap-1 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-40 px-2.5 py-1 text-[11px] font-medium text-white"
              >
                <Save className="h-3 w-3" /> Save
              </button>
            )}
          </div>
        </div>
        <div className="flex-1 min-h-0">
          <Editor
            height="100%"
            theme={theme === 'dark' ? 'vs-dark' : 'light'}
            language={langMap[ext] ?? 'plaintext'}
            value={content}
            onChange={(val) => {
              setContent(val ?? '');
              setDirty(true);
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
            }}
          />
        </div>
      </div>
    </div>
  );
}
