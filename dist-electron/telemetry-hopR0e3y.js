import { fileURLToPath } from "node:url";
import path from "node:path";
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
var __dirname = path.dirname(fileURLToPath(import.meta.url));
function getScriptPath() {
	const appRoot = process.env.APP_ROOT || path.join(__dirname, "..", "..");
	return path.join(appRoot, "electron", "scripts", "get-window.ps1");
}
async function getActiveWindow() {
	try {
		const { stdout } = await execAsync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${getScriptPath()}"`, { timeout: 5e3 });
		const parts = stdout.trim().split("|");
		const title = parts[0] || "";
		const process = parts[1] || "";
		parts[2];
		if (!title && !process) return null;
		return {
			title,
			process,
			timestamp: Date.now()
		};
	} catch (err) {
		console.error("[Telemetry] Error:", String(err).slice(0, 100));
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
		console.log("[Telemetry] Starting active window polling every", this.pollMs, "ms");
		console.log("[Telemetry] Script path:", getScriptPath());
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
