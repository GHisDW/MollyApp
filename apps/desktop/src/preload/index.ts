import { contextBridge, ipcRenderer } from 'electron';
import type { AgentStreamEvent, MollyApi, TerminalOutputEvent } from '@molly/shared';

const api: MollyApi = {
  getSettings: () => ipcRenderer.invoke('molly:getSettings'),
  updateSettings: (patch) => ipcRenderer.invoke('molly:updateSettings', patch),
  getAppInfo: () => ipcRenderer.invoke('molly:getAppInfo'),
  openExternalUrl: (url) => ipcRenderer.invoke('molly:openExternalUrl', url),

  getProviderCatalog: () => ipcRenderer.invoke('molly:getProviderCatalog'),
  listProviderConfigs: () => ipcRenderer.invoke('molly:listProviderConfigs'),
  validateProviderKey: (input) => ipcRenderer.invoke('molly:validateProviderKey', input),
  saveProviderConfig: (input) => ipcRenderer.invoke('molly:saveProviderConfig', input),
  updateProviderConfig: (id, patch) => ipcRenderer.invoke('molly:updateProviderConfig', id, patch),
  deleteProviderConfig: (id) => ipcRenderer.invoke('molly:deleteProviderConfig', id),
  refreshProviderModels: (configId) => ipcRenderer.invoke('molly:refreshProviderModels', configId),
  checkModelSupport: (input) => ipcRenderer.invoke('molly:checkModelSupport', input),

  listModels: (filter) => ipcRenderer.invoke('molly:listModels', filter),
  updateModelPreferences: (id, patch) => ipcRenderer.invoke('molly:updateModelPreferences', id, patch),

  selectWorkspaceFolder: () => ipcRenderer.invoke('molly:selectWorkspaceFolder'),
  listProjects: () => ipcRenderer.invoke('molly:listProjects'),
  openProject: (folderPath) => ipcRenderer.invoke('molly:openProject', folderPath),
  inspectWorkspace: (folderPath) => ipcRenderer.invoke('molly:inspectWorkspace', folderPath),
  listDirectory: (dirPath) => ipcRenderer.invoke('molly:listDirectory', dirPath),
  readWorkspaceFile: (filePath, workspaceRoot) => ipcRenderer.invoke('molly:readWorkspaceFile', filePath, workspaceRoot),
  writeWorkspaceFile: (filePath, content, workspaceRoot) =>
    ipcRenderer.invoke('molly:writeWorkspaceFile', filePath, content, workspaceRoot),

  getGitStatus: (workspacePath) => ipcRenderer.invoke('molly:getGitStatus', workspacePath),
  createGitCheckpoint: (workspacePath, label) => ipcRenderer.invoke('molly:createGitCheckpoint', workspacePath, label),

  listSessions: (filter) => ipcRenderer.invoke('molly:listSessions', filter),
  createSession: (input) => ipcRenderer.invoke('molly:createSession', input),
  getSession: (sessionId) => ipcRenderer.invoke('molly:getSession', sessionId),
  updateSession: (sessionId, patch) => ipcRenderer.invoke('molly:updateSession', sessionId, patch),
  deleteSession: (sessionId) => ipcRenderer.invoke('molly:deleteSession', sessionId),

  runAgentTurn: (input) => ipcRenderer.invoke('molly:runAgentTurn', input),
  cancelAgentRun: (sessionId) => ipcRenderer.invoke('molly:cancelAgentRun', sessionId),
  resolveApproval: (approvalId, decision) => ipcRenderer.invoke('molly:resolveApproval', approvalId, decision),
  getPendingApprovals: (sessionId) => ipcRenderer.invoke('molly:getPendingApprovals', sessionId),
  setExecutionMode: (mode) => ipcRenderer.invoke('molly:setExecutionMode', mode),
  onAgentEvent: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, event: AgentStreamEvent) => callback(event);
    ipcRenderer.on('molly:agentEvent', listener);
    return () => ipcRenderer.removeListener('molly:agentEvent', listener);
  },

  listArtifacts: (projectPath) => ipcRenderer.invoke('molly:listArtifacts', projectPath),
  createArtifact: (input) => ipcRenderer.invoke('molly:createArtifact', input),
  updateArtifact: (id, patch) => ipcRenderer.invoke('molly:updateArtifact', id, patch),
  listResearchFindings: (projectPath) => ipcRenderer.invoke('molly:listResearchFindings', projectPath),
  addResearchFinding: (finding) => ipcRenderer.invoke('molly:addResearchFinding', finding),

  listUsageRecords: (filter) => ipcRenderer.invoke('molly:listUsageRecords', filter),
  getUsageSummary: () => ipcRenderer.invoke('molly:getUsageSummary'),
  runVerification: (input) => ipcRenderer.invoke('molly:runVerification', input),
  listVerificationResults: (projectPath) => ipcRenderer.invoke('molly:listVerificationResults', projectPath),

  spawnTerminal: (cwd) => ipcRenderer.invoke('molly:spawnTerminal', cwd),
  sendTerminalInput: (terminalId, command) => ipcRenderer.invoke('molly:sendTerminalInput', terminalId, command),
  killTerminal: (terminalId) => ipcRenderer.invoke('molly:killTerminal', terminalId),
  onTerminalOutput: (callback) => {
    const listener = (_e: Electron.IpcRendererEvent, event: TerminalOutputEvent) => callback(event);
    ipcRenderer.on('molly:terminalOutput', listener);
    return () => ipcRenderer.removeListener('molly:terminalOutput', listener);
  },
};

contextBridge.exposeInMainWorld('molly', api);
