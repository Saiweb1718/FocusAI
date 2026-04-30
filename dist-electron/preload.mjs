let electron = require("electron");
//#region electron/preload.ts
electron.contextBridge.exposeInMainWorld("electronAPI", {
	getActiveWindow: () => electron.ipcRenderer.invoke("get-active-window"),
	onActiveWindow: (cb) => {
		electron.ipcRenderer.on("active-window", (_e, data) => cb(data));
		return () => electron.ipcRenderer.removeAllListeners("active-window");
	},
	onFocusUpdate: (cb) => {
		electron.ipcRenderer.on("focus-update", (_e, data) => cb(data));
		return () => electron.ipcRenderer.removeAllListeners("focus-update");
	},
	onBurnoutWarning: (cb) => {
		electron.ipcRenderer.on("burnout-warning", (_e, data) => cb(data));
		return () => electron.ipcRenderer.removeAllListeners("burnout-warning");
	},
	startSession: (goal, duration, mode) => electron.ipcRenderer.invoke("start-session", {
		goal,
		duration,
		mode
	}),
	pauseSession: () => electron.ipcRenderer.invoke("pause-session"),
	stopSession: () => electron.ipcRenderer.invoke("stop-session"),
	checkOllama: () => electron.ipcRenderer.invoke("check-ollama"),
	getSettings: () => electron.ipcRenderer.invoke("get-settings"),
	saveSettings: (settings) => electron.ipcRenderer.invoke("save-settings", settings),
	getSessionHistory: () => electron.ipcRenderer.invoke("get-session-history"),
	getDailyStats: (days) => electron.ipcRenderer.invoke("get-daily-stats", days),
	enableHardcoreMode: (domains) => electron.ipcRenderer.invoke("enable-hardcore-mode", domains),
	disableHardcoreMode: () => electron.ipcRenderer.invoke("disable-hardcore-mode")
});
//#endregion
