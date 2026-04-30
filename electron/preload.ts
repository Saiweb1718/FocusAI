import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // Active window
  getActiveWindow: () => ipcRenderer.invoke('get-active-window'),
  onActiveWindow: (cb: (data: any) => void) => {
    ipcRenderer.on('active-window', (_e, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('active-window');
  },

  // Focus updates from AI analysis
  onFocusUpdate: (cb: (data: any) => void) => {
    ipcRenderer.on('focus-update', (_e, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('focus-update');
  },

  // Burnout warnings
  onBurnoutWarning: (cb: (data: any) => void) => {
    ipcRenderer.on('burnout-warning', (_e, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('burnout-warning');
  },

  // Session control
  startSession: (goal: string, duration: number, mode: string) =>
    ipcRenderer.invoke('start-session', { goal, duration, mode }),
  pauseSession: () => ipcRenderer.invoke('pause-session'),
  stopSession: () => ipcRenderer.invoke('stop-session'),

  // Ollama
  checkOllama: () => ipcRenderer.invoke('check-ollama'),

  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings: any) => ipcRenderer.invoke('save-settings', settings),

  // Data
  getSessionHistory: () => ipcRenderer.invoke('get-session-history'),
  getDailyStats: (days?: number) => ipcRenderer.invoke('get-daily-stats', days),

  // Hardcore mode
  enableHardcoreMode: (domains: string[]) => ipcRenderer.invoke('enable-hardcore-mode', domains),
  disableHardcoreMode: () => ipcRenderer.invoke('disable-hardcore-mode'),
});
