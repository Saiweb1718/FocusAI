import { exec } from "node:child_process";
import { promisify } from "node:util";
//#region \0rolldown/runtime.js
var __defProp = Object.defineProperty;
var __exportAll = (all, no_symbols) => {
	let target = {};
	for (var name in all) __defProp(target, name, {
		get: all[name],
		enumerable: true
	});
	if (!no_symbols) __defProp(target, Symbol.toStringTag, { value: "Module" });
	return target;
};
//#endregion
//#region electron/services/telemetry.ts
var telemetry_exports = /* @__PURE__ */ __exportAll({
	TelemetryService: () => TelemetryService,
	getActiveWindow: () => getActiveWindow
});
var execAsync = promisify(exec);
var PS_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinAPI {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$hwnd = [WinAPI]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[void][WinAPI]::GetWindowText($hwnd, $sb, 256)
$pid2 = 0
[void][WinAPI]::GetWindowThreadProcessId($hwnd, [ref]$pid2)
$proc = (Get-Process -Id $pid2 -ErrorAction SilentlyContinue).ProcessName
Write-Output "$($sb.ToString())|$proc"
`;
async function getActiveWindow() {
	try {
		const { stdout } = await execAsync(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${PS_SCRIPT.replace(/\n/g, " ").replace(/"/g, "\\\"")}"`, { timeout: 3e3 });
		const [title, process] = stdout.trim().split("|");
		if (!title && !process) return null;
		return {
			title: title || "",
			process: process || "",
			timestamp: Date.now()
		};
	} catch {
		return null;
	}
}
var TelemetryService = class {
	constructor(pollMs = 3e3) {
		this.interval = null;
		this.listeners = [];
		this.history = [];
		this.pollMs = pollMs;
	}
	onUpdate(cb) {
		this.listeners.push(cb);
	}
	getHistory() {
		return this.history;
	}
	/** Count how many unique processes appeared in the last N seconds */
	getRecentSwitchCount(windowSeconds = 60) {
		const cutoff = Date.now() - windowSeconds * 1e3;
		const recent = this.history.filter((h) => h.timestamp >= cutoff);
		const unique = new Set(recent.map((h) => h.process));
		return Math.max(0, unique.size - 1);
	}
	start() {
		if (this.interval) return;
		this.interval = setInterval(async () => {
			const info = await getActiveWindow();
			if (info) {
				this.history.push(info);
				if (this.history.length > 1e3) this.history = this.history.slice(-500);
				this.listeners.forEach((cb) => cb(info));
			}
		}, this.pollMs);
	}
	stop() {
		if (this.interval) {
			clearInterval(this.interval);
			this.interval = null;
		}
	}
};
//#endregion
export { telemetry_exports as n, TelemetryService as t };
