import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { Play, RotateCcw } from 'lucide-react';

interface IntegratedTerminalProps {
  cwd: string | null;
}

export function IntegratedTerminal({ cwd }: IntegratedTerminalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const terminalIdRef = useRef<string | null>(null);
  const [commandInput, setCommandInput] = useState('');
  const [connected, setConnected] = useState(false);

  const startShell = async () => {
    if (terminalIdRef.current) {
      await window.molly.killTerminal(terminalIdRef.current);
    }
    const id = await window.molly.spawnTerminal(cwd ?? '');
    terminalIdRef.current = id;
    setConnected(true);
    termRef.current?.writeln(`\x1b[35m[Molly Terminal connected in ${cwd || 'home'}]\x1b[0m`);
  };

  useEffect(() => {
    if (!containerRef.current) return;
    const term = new Terminal({
      theme: {
        background: '#0c0c10',
        foreground: '#ececf1',
        cursor: '#8b5cf6',
      },
      fontSize: 12,
      fontFamily: 'Consolas, "Cascadia Code", monospace',
      convertEol: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(containerRef.current);
    fit.fit();
    termRef.current = term;

    const unsub = window.molly.onTerminalOutput((ev) => {
      if (ev.terminalId === terminalIdRef.current) {
        term.write(ev.data);
      }
    });

    const onResize = () => fit.fit();
    window.addEventListener('resize', onResize);
    void startShell();

    return () => {
      window.removeEventListener('resize', onResize);
      unsub();
      if (terminalIdRef.current) {
        void window.molly.killTerminal(terminalIdRef.current);
      }
      term.dispose();
    };
  }, [cwd]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim() || !terminalIdRef.current) return;
    await window.molly.sendTerminalInput(terminalIdRef.current, commandInput);
    setCommandInput('');
  };

  return (
    <div className="flex flex-col h-full bg-[#0c0c10]">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 bg-[#13131a]">
        <span className="text-xs text-[#9898a6]">
          Terminal {connected ? '• Active' : '• Disconnected'} ({cwd ?? 'default'})
        </span>
        <button
          onClick={() => void startShell()}
          className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-0.5 text-[11px] text-[#9898a6] hover:text-white"
        >
          <RotateCcw className="h-3 w-3" /> Restart
        </button>
      </div>
      <div ref={containerRef} className="flex-1 min-h-0 p-2 overflow-hidden" />
      <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2 border-t border-white/10 p-2 bg-[#13131a]">
        <input
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder="Type a shell command and press Enter..."
          className="flex-1 rounded-lg border border-white/10 bg-[#0c0c10] px-3 py-1.5 text-xs text-white focus:border-violet-500 focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs font-medium text-white"
        >
          <Play className="h-3 w-3" /> Run
        </button>
      </form>
    </div>
  );
}
