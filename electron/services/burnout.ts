// Burnout Detection — Monitors context-switching frequency
import type { BrowserWindow } from 'electron';

export class BurnoutDetector {
  private switchTimestamps: number[] = [];
  private lastProcess = '';
  private warningCooldownMs = 300000; // 5 min cooldown between warnings
  private lastWarningAt = 0;

  /** Call this every time the active window changes */
  recordSwitch(processName: string) {
    if (processName !== this.lastProcess && this.lastProcess !== '') {
      this.switchTimestamps.push(Date.now());
      // Keep only last 5 minutes of data
      const cutoff = Date.now() - 300000;
      this.switchTimestamps = this.switchTimestamps.filter(t => t >= cutoff);
    }
    this.lastProcess = processName;
  }

  /** Returns the number of app switches in the last N seconds */
  getSwitchCount(windowSeconds = 60): number {
    const cutoff = Date.now() - windowSeconds * 1000;
    return this.switchTimestamps.filter(t => t >= cutoff).length;
  }

  /** Check if burnout warning should be triggered */
  shouldWarn(threshold = 8): boolean {
    // If more than `threshold` switches in 60 seconds, warn
    const count = this.getSwitchCount(60);
    const now = Date.now();
    if (count >= threshold && now - this.lastWarningAt > this.warningCooldownMs) {
      this.lastWarningAt = now;
      return true;
    }
    return false;
  }

  /** Send warning to the renderer */
  sendWarning(win: BrowserWindow) {
    if (this.shouldWarn()) {
      win.webContents.send('burnout-warning', {
        message: 'High context-switching detected! Consider taking a short break.',
        switchCount: this.getSwitchCount(60),
        timestamp: Date.now(),
      });
    }
  }
}
