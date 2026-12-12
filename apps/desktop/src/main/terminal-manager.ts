import crypto from 'node:crypto';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { TerminalOutputEvent } from '@molly/shared';

export class TerminalManager {
  private readonly terminals = new Map<string, ChildProcessWithoutNullStreams>();

  constructor(private readonly emitOutput: (event: TerminalOutputEvent) => void) {}

  public spawn(cwd: string, shell: 'powershell' | 'cmd' = 'powershell'): string {
    const terminalId = crypto.randomUUID();
    const isWin = process.platform === 'win32';
    const bin = isWin ? (shell === 'cmd' ? 'cmd.exe' : 'powershell.exe') : '/bin/sh';
    const args = isWin ? (shell === 'cmd' ? [] : ['-NoLogo', '-NoExit']) : [];

    const child = spawn(bin, args, {
      cwd,
      windowsHide: true,
      env: { ...process.env },
    });

    this.terminals.set(terminalId, child);

    child.stdout.on('data', (buf: Buffer) => {
      this.emitOutput({ terminalId, data: buf.toString('utf8'), stream: 'stdout' });
    });

    child.stderr.on('data', (buf: Buffer) => {
      this.emitOutput({ terminalId, data: buf.toString('utf8'), stream: 'stderr' });
    });

    child.on('close', (code) => {
      this.terminals.delete(terminalId);
      this.emitOutput({
        terminalId,
        data: `\r\n[Process exited with code ${code ?? 0}]\r\n`,
        stream: 'system',
      });
    });

    return terminalId;
  }

  public sendInput(terminalId: string, command: string): void {
    const child = this.terminals.get(terminalId);
    if (!child) throw new Error(`Terminal not found: ${terminalId}`);
    child.stdin.write(command.endsWith('\n') ? command : `${command}\r\n`);
  }

  public kill(terminalId: string): void {
    const child = this.terminals.get(terminalId);
    if (!child) return;
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
    } else {
      child.kill('SIGKILL');
    }
    this.terminals.delete(terminalId);
  }

  public killAll(): void {
    for (const id of Array.from(this.terminals.keys())) {
      this.kill(id);
    }
  }
}
