// Telemetry Service — Gets the active window by running a PowerShell script file
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Resolve the script path relative to the compiled output
// In dev: dist-electron/services/ → need to go up to project root → electron/scripts/
// We'll resolve from APP_ROOT which is set in main.ts
function getScriptPath(): string {
  const appRoot = process.env.APP_ROOT || path.join(__dirname, '..', '..');
  return path.join(appRoot, 'electron', 'scripts', 'get-window.ps1');
}

export interface ActiveWindowInfo {
  title: string;
  process: string;
  timestamp: number;
}

export async function getActiveWindow(): Promise<ActiveWindowInfo | null> {
  try {
    const scriptPath = getScriptPath();
    const { stdout } = await execAsync(
      `powershell -NoProfile -ExecutionPolicy Bypass -File "${scriptPath}"`,
      { timeout: 5000 }
    );
    const parts = stdout.trim().split('|');
    const title = parts[0] || '';
    const process = parts[1] || '';
    const processPath = parts[2] || '';
    if (!title && !process) return null;
    return { title, process, timestamp: Date.now() };
  } catch (err) {
    console.error('[Telemetry] Error:', String(err).slice(0, 100));
    return null;
  }
}

export type TelemetryCallback = (info: ActiveWindowInfo) => void;

export class TelemetryService {
  private interval: ReturnType<typeof setInterval> | null = null;
  private listeners: TelemetryCallback[] = [];
  private history: ActiveWindowInfo[] = [];
  private pollMs: number;

  constructor(pollMs = 3000) {
    this.pollMs = pollMs;
  }

  onUpdate(cb: TelemetryCallback) {
    this.listeners.push(cb);
  }

  getHistory() {
    return this.history;
  }

  /** Count how many unique processes appeared in the last N seconds */
  getRecentSwitchCount(windowSeconds = 60): number {
    const cutoff = Date.now() - windowSeconds * 1000;
    const recent = this.history.filter(h => h.timestamp >= cutoff);
    const unique = new Set(recent.map(h => h.process));
    return Math.max(0, unique.size - 1);
  }

  start() {
    if (this.interval) return;
    console.log('[Telemetry] Starting active window polling every', this.pollMs, 'ms');
    console.log('[Telemetry] Script path:', getScriptPath());

    this.interval = setInterval(async () => {
      const info = await getActiveWindow();
      if (info) {
        this.history.push(info);
        if (this.history.length > 1000) this.history = this.history.slice(-500);
        this.listeners.forEach(cb => cb(info));
      }
    }, this.pollMs);
  }

  stop() {
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
  }
}
