import { app, BrowserWindow, ipcMain } from 'electron';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TelemetryService } from './services/telemetry';
import { BurnoutDetector } from './services/burnout';
import { analyzeFocus } from './services/aiRouter';
import { checkOllamaAvailable, getOllamaModels } from './services/ollama';
import { blockDomains, unblockDomains } from './services/hardcore';
import { getSettings, saveSettings, addSession, getSessionHistory, getDailyStats } from './services/store';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path.join(__dirname, '..');

export const VITE_DEV_SERVER_URL = process.env['VITE_DEV_SERVER_URL'];
export const MAIN_DIST = path.join(process.env.APP_ROOT, 'dist-electron');
export const RENDERER_DIST = path.join(process.env.APP_ROOT, 'dist');
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, 'public') : RENDERER_DIST;

let win: BrowserWindow | null;
const telemetry = new TelemetryService(3000);
const burnout = new BurnoutDetector();

// ─── Session State ───
let activeSession: {
  id: string;
  goal: string;
  mode: string;
  startTime: number;
  duration: number;
  focusScores: number[];
  distractions: number;
  appLog: { process: string; title: string; category: string; timestamp: number }[];
  paused: boolean;
  analysisInterval: ReturnType<typeof setInterval> | null;
} | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'default',
    backgroundColor: '#07070e',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  // Open DevTools for debugging
  win.webContents.openDevTools();

  console.log('[FocusAI] Preload path:', path.join(__dirname, 'preload.mjs'));
  console.log('[FocusAI] VITE_DEV_SERVER_URL:', VITE_DEV_SERVER_URL);

  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(RENDERER_DIST, 'index.html'));
  }

  // Start telemetry (active window tracking)
  telemetry.start();
  console.log('[FocusAI] Telemetry started');
  telemetry.onUpdate((info) => {
    burnout.recordSwitch(info.process);
    if (win) burnout.sendWarning(win);
    // Send live window info to renderer
    win?.webContents.send('active-window', info);
  });
}

// ─── IPC Handlers ───

// Get active window info on demand
ipcMain.handle('get-active-window', async () => {
  const { getActiveWindow } = await import('./services/telemetry');
  return getActiveWindow();
});

// Check Ollama status
ipcMain.handle('check-ollama', async () => {
  const available = await checkOllamaAvailable();
  const models = available ? await getOllamaModels() : [];
  return { available, models };
});

// Start a focus session
ipcMain.handle('start-session', async (_e, data: { goal: string; duration: number; mode: string }) => {
  console.log('[FocusAI] START SESSION:', data);
  const settings = await getSettings();
  console.log('[FocusAI] AI Provider:', settings.aiProvider, '| Ollama model:', settings.ollamaModel);

  activeSession = {
    id: `sess-${Date.now()}`,
    goal: data.goal,
    mode: data.mode,
    startTime: Date.now(),
    duration: data.duration,
    focusScores: [],
    distractions: 0,
    appLog: [],
    paused: false,
    analysisInterval: null,
  };

  // If hardcore mode is on, block domains
  if (settings.hardcoreMode) {
    await blockDomains(settings.blockedDomains);
  }

  // Start periodic AI analysis every 15 seconds
  activeSession.analysisInterval = setInterval(async () => {
    if (!activeSession || activeSession.paused) return;

    const history = telemetry.getHistory();
    console.log('[FocusAI] Telemetry history length:', history.length);
    const latest = history[history.length - 1];
    if (!latest) { console.log('[FocusAI] No telemetry data yet'); return; }

    console.log('[FocusAI] Analyzing:', latest.process, '|', latest.title.slice(0, 50));

    const providerConfig = {
      id: (settings.aiProvider === 'local' ? 'ollama' : settings.aiProvider) as any,
      apiKey: settings.apiKeys[settings.aiProvider],
      model: settings.ollamaModel,
    };

    const result = await analyzeFocus(providerConfig, activeSession.goal, latest.title, latest.process);
    console.log('[FocusAI] AI Result:', JSON.stringify(result));

    activeSession.focusScores.push(result.focusScore);
    activeSession.appLog.push({
      process: latest.process,
      title: latest.title,
      category: result.category,
      timestamp: Date.now(),
    });

    if (result.category === 'distraction') {
      activeSession.distractions++;
    }

    // Send focus update to renderer
    const payload = {
      ...result,
      sessionElapsed: Math.floor((Date.now() - activeSession.startTime) / 1000),
      avgScore: activeSession.focusScores.length > 0
        ? Math.round(activeSession.focusScores.reduce((a, b) => a + b, 0) / activeSession.focusScores.length)
        : 0,
      distractions: activeSession.distractions,
      currentWindow: { title: latest.title, process: latest.process },
    };
    console.log('[FocusAI] Sending to renderer:', JSON.stringify(payload).slice(0, 200));
    win?.webContents.send('focus-update', payload);
  }, 10000);

  return { id: activeSession.id, started: true };
});

// Pause/resume session
ipcMain.handle('pause-session', async () => {
  if (activeSession) {
    activeSession.paused = !activeSession.paused;
    return { paused: activeSession.paused };
  }
  return { paused: false };
});

// Stop session
ipcMain.handle('stop-session', async () => {
  if (!activeSession) return { stopped: false };

  if (activeSession.analysisInterval) {
    clearInterval(activeSession.analysisInterval);
  }

  const settings = await getSettings();
  if (settings.hardcoreMode) {
    await unblockDomains();
  }

  const avgScore = activeSession.focusScores.length > 0
    ? Math.round(activeSession.focusScores.reduce((a, b) => a + b, 0) / activeSession.focusScores.length)
    : 0;

  await addSession({
    id: activeSession.id,
    goal: activeSession.goal,
    mode: activeSession.mode,
    startTime: activeSession.startTime,
    endTime: Date.now(),
    focusScores: activeSession.focusScores,
    avgFocusScore: avgScore,
    distractions: activeSession.distractions,
    appLog: activeSession.appLog,
  });

  const result = { stopped: true, avgScore, distractions: activeSession.distractions };
  activeSession = null;
  return result;
});

// Settings
ipcMain.handle('get-settings', async () => getSettings());
ipcMain.handle('save-settings', async (_e, settings) => {
  await saveSettings(settings);
  return { saved: true };
});

// Session history & stats
ipcMain.handle('get-session-history', async () => getSessionHistory());
ipcMain.handle('get-daily-stats', async (_e, days = 7) => getDailyStats(days));

// Hardcore mode
ipcMain.handle('enable-hardcore-mode', async (_e, domains: string[]) => blockDomains(domains));
ipcMain.handle('disable-hardcore-mode', async () => unblockDomains());

// ─── App lifecycle ───
app.on('window-all-closed', () => {
  telemetry.stop();
  if (activeSession?.analysisInterval) clearInterval(activeSession.analysisInterval);
  if (process.platform !== 'darwin') { app.quit(); win = null; }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.whenReady().then(createWindow);
