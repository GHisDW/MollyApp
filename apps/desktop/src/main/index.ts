import path from 'node:path';
import { app, BrowserWindow } from 'electron';
import { MollyDatabase } from '@molly/database';
import { ModelRouter } from '@molly/model-router';
import { SessionManager } from '@molly/session-manager';
import { ArtifactEngine } from '@molly/artifact-engine';
import { ResearchEngine } from '@molly/research-engine';
import { UsageTracker } from '@molly/usage-tracker';
import { ApprovalGate } from '@molly/tool-engine';
import { VerificationEngine } from '@molly/verification-engine';
import { AgentCore } from '@molly/agent-core';
import { OsCredentialStore } from './credential-store.js';
import { TerminalManager } from './terminal-manager.js';
import { registerIpcHandlers } from './ipc-handlers.js';

let mainWindow: BrowserWindow | null = null;
let db: MollyDatabase | null = null;
let terminalManager: TerminalManager | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#1e1e22',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#17171a',
      symbolColor: '#9a9aa6',
      height: 36,
    },
    title: 'Molly',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  const userDataPath = process.env.MOLLY_USER_DATA_DIR || app.getPath('userData');
  db = new MollyDatabase(path.join(userDataPath, 'molly.db'));
  const credStore = new OsCredentialStore(userDataPath);
  const router = new ModelRouter();
  const sessions = new SessionManager(db);
  sessions.recoverInterruptedSessions();

  const artifacts = new ArtifactEngine(db);
  const research = new ResearchEngine(db);
  const usage = new UsageTracker(db);
  const approvalGate = new ApprovalGate();
  const verification = new VerificationEngine(db);

  const agent = new AgentCore({
    db,
    router,
    sessions,
    artifacts,
    research,
    usage,
    approvalGate,
    getCredentials: (ref) => credStore.getCredentials(ref),
    emitEvent: (event) => {
      mainWindow?.webContents.send('molly:agentEvent', event);
    },
  });

  terminalManager = new TerminalManager((event) => {
    mainWindow?.webContents.send('molly:terminalOutput', event);
  });

  registerIpcHandlers(
    {
      db,
      credStore,
      router,
      sessions,
      artifacts,
      research,
      usage,
      approvalGate,
      verification,
      agent,
      terminal: terminalManager,
    },
    () => mainWindow,
  );

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  terminalManager?.killAll();
  db?.close();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
