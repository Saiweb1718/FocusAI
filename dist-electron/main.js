import { t as TelemetryService } from "./telemetry-hopR0e3y.js";
import { BrowserWindow, app, ipcMain } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, writeFile } from "node:fs/promises";
//#region electron/services/burnout.ts
var BurnoutDetector = class {
	constructor() {
		this.switchTimestamps = [];
		this.lastProcess = "";
		this.warningCooldownMs = 3e5;
		this.lastWarningAt = 0;
	}
	/** Call this every time the active window changes */
	recordSwitch(processName) {
		if (processName !== this.lastProcess && this.lastProcess !== "") {
			this.switchTimestamps.push(Date.now());
			const cutoff = Date.now() - 3e5;
			this.switchTimestamps = this.switchTimestamps.filter((t) => t >= cutoff);
		}
		this.lastProcess = processName;
	}
	/** Returns the number of app switches in the last N seconds */
	getSwitchCount(windowSeconds = 60) {
		const cutoff = Date.now() - windowSeconds * 1e3;
		return this.switchTimestamps.filter((t) => t >= cutoff).length;
	}
	/** Check if burnout warning should be triggered */
	shouldWarn(threshold = 8) {
		const count = this.getSwitchCount(60);
		const now = Date.now();
		if (count >= threshold && now - this.lastWarningAt > this.warningCooldownMs) {
			this.lastWarningAt = now;
			return true;
		}
		return false;
	}
	/** Send warning to the renderer */
	sendWarning(win) {
		if (this.shouldWarn()) win.webContents.send("burnout-warning", {
			message: "High context-switching detected! Consider taking a short break.",
			switchCount: this.getSwitchCount(60),
			timestamp: Date.now()
		});
	}
};
//#endregion
//#region electron/services/classifier.ts
var PRODUCTIVE_APPS = {
	code: "VS Code",
	devenv: "Visual Studio",
	idea64: "IntelliJ",
	webstorm64: "WebStorm",
	pycharm64: "PyCharm",
	rider64: "Rider",
	sublime_text: "Sublime Text",
	"notepad++": "Notepad++",
	WindowsTerminal: "Terminal",
	powershell: "PowerShell",
	cmd: "CMD",
	wt: "Terminal",
	mintty: "Git Bash",
	Postman: "Postman",
	GitHubDesktop: "GitHub Desktop",
	figma: "Figma",
	Notion: "Notion",
	Obsidian: "Obsidian",
	excel: "Excel",
	winword: "Word",
	powerpnt: "PowerPoint",
	onenote: "OneNote",
	docker: "Docker",
	pgadmin4: "pgAdmin",
	dbeaver: "DBeaver",
	studio64: "Android Studio",
	Xcode: "Xcode"
};
var DISTRACTION_APPS = {
	Spotify: "Spotify",
	Discord: "Discord",
	Telegram: "Telegram",
	WhatsApp: "WhatsApp",
	steamwebhelper: "Steam",
	EpicGamesLauncher: "Epic Games",
	vlc: "VLC"
};
var BROWSER_NAMES = [
	"chrome",
	"msedge",
	"firefox",
	"brave",
	"opera",
	"vivaldi",
	"arc"
];
var PRODUCTIVE_TITLE_KEYWORDS = [
	"leetcode",
	"hackerrank",
	"codeforces",
	"codewars",
	"codepen",
	"codesandbox",
	"replit",
	"github.com",
	"gitlab",
	"bitbucket",
	"stackoverflow",
	"stack overflow",
	"mdn web docs",
	"developer.mozilla",
	"w3schools",
	"geeksforgeeks",
	"tutorialspoint",
	"freecodecamp",
	"coursera",
	"udemy",
	"pluralsight",
	"khan academy",
	"edx.org",
	"npm",
	"pypi",
	"docs.python",
	"docs.rs",
	"pkg.go.dev",
	"maven",
	"vercel",
	"netlify",
	"heroku",
	"railway",
	"render.com",
	"aws console",
	"google cloud",
	"azure portal",
	"postman",
	"swagger",
	"graphql",
	"jira",
	"trello",
	"linear",
	"asana",
	"notion.so",
	"clickup",
	"chatgpt",
	"claude.ai",
	"gemini.google",
	"copilot",
	"perplexity",
	"localhost",
	"127.0.0.1",
	"figma.com",
	"canva.com",
	"dribbble",
	"docs.google",
	"sheets.google",
	"slides.google",
	"office.com",
	"documentation",
	"api reference",
	"tutorial",
	"guide",
	"how to"
];
var DISTRACTION_TITLE_KEYWORDS = [
	"reddit.com",
	"r/",
	"twitter.com",
	"x.com",
	"/status/",
	"instagram",
	"facebook.com",
	"tiktok",
	"snapchat",
	"pinterest",
	"threads.net",
	"tumblr",
	"netflix",
	"prime video",
	"hotstar",
	"disney+",
	"hulu",
	"twitch.tv",
	"crunchyroll",
	"9gag",
	"imgur",
	"buzzfeed",
	"memes",
	"amazon.com/s",
	"amazon.com/dp",
	"flipkart",
	"myntra",
	"ebay",
	"aliexpress",
	"etsy.com",
	"yahoo.com",
	"msn.com",
	"steam store",
	"epic games store",
	"itch.io"
];
function extractGoalKeywords(goal) {
	const stop = new Set([
		"the",
		"a",
		"an",
		"is",
		"on",
		"in",
		"to",
		"for",
		"of",
		"and",
		"or",
		"my",
		"i",
		"am",
		"do",
		"with"
	]);
	return goal.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !stop.has(w));
}
function titleMatchesGoal(title, goalKeywords) {
	const t = title.toLowerCase();
	let matches = 0;
	for (const kw of goalKeywords) if (t.includes(kw)) matches++;
	if (goalKeywords.length === 0) return 0;
	return matches / goalKeywords.length;
}
function classifyYouTube(title, goalKeywords) {
	title.toLowerCase();
	const isWatching = /watch|shorts|▶|playing/i.test(title);
	const goalMatch = titleMatchesGoal(title, goalKeywords);
	if (/tutorial|course|learn|crash course|beginner|advanced|explained|how to|lecture|lesson/i.test(title) || goalMatch > .3) return {
		focusScore: 65,
		category: "productive",
		reason: `YouTube tutorial related to your goal`,
		confidence: 75,
		source: "rules"
	};
	if (isWatching) return {
		focusScore: 10,
		category: "distraction",
		reason: "Watching YouTube — not related to goal",
		confidence: 85,
		source: "rules"
	};
	return {
		focusScore: 30,
		category: "neutral",
		reason: "On YouTube — not clearly related to goal",
		confidence: 60,
		source: "rules"
	};
}
/**
* Smart classification with goal awareness.
* Returns null only when completely unsure → falls through to LLM.
*/
function classifyWithRules(goal, windowTitle, processName) {
	const proc = processName.toLowerCase();
	const title = windowTitle.toLowerCase();
	const goalKws = extractGoalKeywords(goal);
	const goalMatch = titleMatchesGoal(windowTitle, goalKws);
	if (PRODUCTIVE_APPS[processName] || PRODUCTIVE_APPS[proc]) {
		const label = PRODUCTIVE_APPS[processName] || PRODUCTIVE_APPS[proc];
		return {
			focusScore: Math.min(100, 82 + (goalMatch > 0 ? 10 : 0)),
			category: "productive",
			reason: `Using ${label}${goalMatch > 0 ? " — matches your goal" : ""}`,
			confidence: 90,
			source: "rules"
		};
	}
	if (DISTRACTION_APPS[processName] || DISTRACTION_APPS[proc]) return {
		focusScore: 12,
		category: "distraction",
		reason: `Using ${DISTRACTION_APPS[processName] || DISTRACTION_APPS[proc]} — not work related`,
		confidence: 85,
		source: "rules"
	};
	if (BROWSER_NAMES.includes(proc)) {
		if (/youtube/i.test(title)) return classifyYouTube(windowTitle, goalKws);
		for (const kw of PRODUCTIVE_TITLE_KEYWORDS) if (title.includes(kw.toLowerCase())) return {
			focusScore: Math.min(100, 78 + (goalMatch > 0 ? 10 : 0)),
			category: "productive",
			reason: `Browsing ${kw}${goalMatch > 0 ? " — matches your goal" : ""}`,
			confidence: 85,
			source: "rules"
		};
		for (const kw of DISTRACTION_TITLE_KEYWORDS) if (title.includes(kw.toLowerCase())) return {
			focusScore: 8,
			category: "distraction",
			reason: `Browsing ${kw} — not work related`,
			confidence: 88,
			source: "rules"
		};
		if (goalMatch >= .4) return {
			focusScore: 70,
			category: "productive",
			reason: "Browser content matches your goal keywords",
			confidence: 70,
			source: "rules"
		};
		return null;
	}
	if (goalMatch >= .4) return {
		focusScore: 65,
		category: "productive",
		reason: "Activity matches your goal keywords",
		confidence: 65,
		source: "rules"
	};
	return null;
}
//#endregion
//#region electron/services/ollama.ts
var OLLAMA_BASE = "http://localhost:11434";
function buildPrompt(goal, windowTitle, processName) {
	return `You are a focus-tracking AI. Decide if the user's current activity helps their goal.

GOAL: "${goal}"
APP: ${processName}
WINDOW: "${windowTitle}"

SCORING RULES:
- 80-100: Directly working on the goal (coding in IDE, reading relevant docs)
- 50-79: Indirectly helpful (searching for solutions, reading related content)  
- 20-49: Neutral/unclear (file explorer, settings, generic browsing)
- 0-19: Clear distraction (social media, entertainment, shopping, gaming)

IMPORTANT CONTEXT:
- Browser tabs showing code platforms (GitHub, LeetCode, StackOverflow) = productive for coding goals
- YouTube tutorials related to the goal = productive (score 60-75)
- YouTube entertainment = distraction (score 5-15)
- Terminal/CLI/PowerShell = usually productive for dev goals
- AI chat tools (ChatGPT, Claude) = productive for problem-solving

Respond ONLY with this JSON (no markdown, no explanation):
{"focusScore":<0-100>,"category":"<productive|neutral|distraction>","reason":"<10 words max>","confidence":<0-100>}`;
}
async function checkOllamaAvailable() {
	try {
		return (await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(2e3) })).ok;
	} catch {
		return false;
	}
}
async function getOllamaModels() {
	try {
		return ((await (await fetch(`${OLLAMA_BASE}/api/tags`)).json()).models || []).map((m) => m.name);
	} catch {
		return [];
	}
}
async function analyzeWithOllama(goal, windowTitle, processName, model = "llama3.2:1b") {
	try {
		const text = (await (await fetch(`${OLLAMA_BASE}/api/generate`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				model,
				prompt: buildPrompt(goal, windowTitle, processName),
				stream: false,
				options: {
					temperature: .1,
					num_predict: 120
				}
			}),
			signal: AbortSignal.timeout(15e3)
		})).json()).response || "";
		console.log("[Ollama] Raw response:", text.slice(0, 200));
		const start = text.indexOf("{");
		if (start !== -1) {
			let depth = 0;
			let end = start;
			for (let i = start; i < text.length; i++) {
				if (text[i] === "{") depth++;
				if (text[i] === "}") depth--;
				if (depth === 0) {
					end = i + 1;
					break;
				}
			}
			const jsonStr = text.slice(start, end);
			try {
				const parsed = JSON.parse(jsonStr);
				const cat = String(parsed.category || "").toLowerCase();
				return {
					focusScore: Math.max(0, Math.min(100, Number(parsed.focusScore) || 50)),
					category: [
						"productive",
						"neutral",
						"distraction"
					].includes(cat) ? cat : "neutral",
					reason: String(parsed.reason || "Unable to determine").slice(0, 80),
					confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 50))
				};
			} catch {}
		}
		return {
			focusScore: 50,
			category: "neutral",
			reason: "Could not parse AI response",
			confidence: 20
		};
	} catch (err) {
		return {
			focusScore: 50,
			category: "neutral",
			reason: `Ollama error: ${String(err).slice(0, 60)}`,
			confidence: 0
		};
	}
}
//#endregion
//#region electron/services/cloudLLM.ts
function buildSystemPrompt() {
	return `You are a focus analysis AI embedded in a productivity app. When given the user's goal and their current active window, you must respond ONLY with a JSON object:
{"focusScore": <0-100>, "category": "<productive|neutral|distraction>", "reason": "<short explanation>", "confidence": <0-100>}
Do not include markdown formatting, code blocks, or any text outside the JSON.`;
}
function buildUserPrompt(goal, windowTitle, processName) {
	return `Goal: "${goal}"\nActive app: ${processName}\nWindow title: "${windowTitle}"\n\nIs this focused on the goal?`;
}
function parseResponse(text) {
	try {
		const jsonMatch = text.match(/\{[\s\S]*\}/);
		if (jsonMatch) {
			const parsed = JSON.parse(jsonMatch[0]);
			return {
				focusScore: Math.max(0, Math.min(100, Number(parsed.focusScore) || 50)),
				category: [
					"productive",
					"neutral",
					"distraction"
				].includes(parsed.category) ? parsed.category : "neutral",
				reason: String(parsed.reason || "Unable to determine"),
				confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 50))
			};
		}
	} catch {}
	return {
		focusScore: 50,
		category: "neutral",
		reason: "Could not parse response",
		confidence: 0
	};
}
async function analyzeWithOpenAI(apiKey, goal, windowTitle, processName) {
	return parseResponse((await (await fetch("https://api.openai.com/v1/chat/completions", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"Authorization": `Bearer ${apiKey}`
		},
		body: JSON.stringify({
			model: "gpt-4o-mini",
			messages: [{
				role: "system",
				content: buildSystemPrompt()
			}, {
				role: "user",
				content: buildUserPrompt(goal, windowTitle, processName)
			}],
			temperature: .1,
			max_tokens: 150
		}),
		signal: AbortSignal.timeout(1e4)
	})).json()).choices?.[0]?.message?.content || "");
}
async function analyzeWithClaude(apiKey, goal, windowTitle, processName) {
	return parseResponse((await (await fetch("https://api.anthropic.com/v1/messages", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"x-api-key": apiKey,
			"anthropic-version": "2023-06-01"
		},
		body: JSON.stringify({
			model: "claude-3-haiku-20240307",
			max_tokens: 150,
			system: buildSystemPrompt(),
			messages: [{
				role: "user",
				content: buildUserPrompt(goal, windowTitle, processName)
			}]
		}),
		signal: AbortSignal.timeout(1e4)
	})).json()).content?.[0]?.text || "");
}
async function analyzeWithGemini(apiKey, goal, windowTitle, processName) {
	return parseResponse((await (await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			contents: [{ parts: [{ text: `${buildSystemPrompt()}\n\n${buildUserPrompt(goal, windowTitle, processName)}` }] }],
			generationConfig: {
				temperature: .1,
				maxOutputTokens: 150
			}
		}),
		signal: AbortSignal.timeout(1e4)
	})).json()).candidates?.[0]?.content?.parts?.[0]?.text || "");
}
//#endregion
//#region electron/services/aiRouter.ts
async function analyzeFocus(provider, goal, windowTitle, processName) {
	const ruleResult = classifyWithRules(goal, windowTitle, processName);
	if (ruleResult && ruleResult.confidence >= 80) {
		console.log("[AI Router] Rule match (confidence:", ruleResult.confidence, "):", ruleResult.reason);
		return {
			...ruleResult,
			provider: "rules"
		};
	}
	try {
		switch (provider.id) {
			case "ollama":
				if (!await checkOllamaAvailable()) {
					if (ruleResult) return {
						...ruleResult,
						provider: "rules (ollama offline)"
					};
					return {
						focusScore: 50,
						category: "neutral",
						reason: "Ollama not running. Start with `ollama serve`.",
						confidence: 0,
						provider: "ollama"
					};
				}
				return {
					...await analyzeWithOllama(goal, windowTitle, processName, provider.model || "llama3.2:1b"),
					provider: "ollama"
				};
			case "openai":
				if (!provider.apiKey) return ruleResult ? {
					...ruleResult,
					provider: "rules"
				} : {
					focusScore: 50,
					category: "neutral",
					reason: "No OpenAI API key",
					confidence: 0,
					provider: "openai"
				};
				return {
					...await analyzeWithOpenAI(provider.apiKey, goal, windowTitle, processName),
					provider: "openai"
				};
			case "claude":
				if (!provider.apiKey) return ruleResult ? {
					...ruleResult,
					provider: "rules"
				} : {
					focusScore: 50,
					category: "neutral",
					reason: "No Claude API key",
					confidence: 0,
					provider: "claude"
				};
				return {
					...await analyzeWithClaude(provider.apiKey, goal, windowTitle, processName),
					provider: "claude"
				};
			case "gemini":
				if (!provider.apiKey) return ruleResult ? {
					...ruleResult,
					provider: "rules"
				} : {
					focusScore: 50,
					category: "neutral",
					reason: "No Gemini API key",
					confidence: 0,
					provider: "gemini"
				};
				return {
					...await analyzeWithGemini(provider.apiKey, goal, windowTitle, processName),
					provider: "gemini"
				};
			default: return ruleResult ? {
				...ruleResult,
				provider: "rules"
			} : {
				focusScore: 50,
				category: "neutral",
				reason: "Unknown provider",
				confidence: 0,
				provider: "unknown"
			};
		}
	} catch (err) {
		if (ruleResult) return {
			...ruleResult,
			provider: "rules (llm error)"
		};
		return {
			focusScore: 50,
			category: "neutral",
			reason: `Error: ${err}`,
			confidence: 0,
			provider: provider.id
		};
	}
}
//#endregion
//#region electron/services/hardcore.ts
var execAsync = promisify(exec);
var HOSTS_PATH = "C:\\Windows\\System32\\drivers\\etc\\hosts";
var MARKER_START = "# FOCUSAI-BLOCK-START";
var MARKER_END = "# FOCUSAI-BLOCK-END";
async function blockDomains(domains) {
	try {
		const cleaned = removeBlock(await readFile(HOSTS_PATH, "utf-8"));
		const blockLines = domains.flatMap((d) => [`127.0.0.1 ${d}`, `127.0.0.1 www.${d}`]);
		await execAsync(`powershell -Command "Start-Process powershell -ArgumentList '-NoProfile','-Command','Set-Content -Path ''${HOSTS_PATH}'' -Value ''${`${cleaned.trimEnd()}\n\n${MARKER_START}\n${blockLines.join("\n")}\n${MARKER_END}\n`.replace(/'/g, "''")}'' -Encoding ASCII' -Verb RunAs -Wait"`, { timeout: 15e3 });
		await execAsync("ipconfig /flushdns", { timeout: 5e3 }).catch(() => {});
		return { success: true };
	} catch (err) {
		return {
			success: false,
			error: `Failed to modify hosts file: ${err}`
		};
	}
}
async function unblockDomains() {
	try {
		await execAsync(`powershell -Command "Start-Process powershell -ArgumentList '-NoProfile','-Command','Set-Content -Path ''${HOSTS_PATH}'' -Value ''${removeBlock(await readFile(HOSTS_PATH, "utf-8")).replace(/'/g, "''")}'' -Encoding ASCII' -Verb RunAs -Wait"`, { timeout: 15e3 });
		await execAsync("ipconfig /flushdns", { timeout: 5e3 }).catch(() => {});
		return { success: true };
	} catch (err) {
		return {
			success: false,
			error: `Failed to restore hosts file: ${err}`
		};
	}
}
function removeBlock(content) {
	const regex = new RegExp(`\\n*${MARKER_START}[\\s\\S]*?${MARKER_END}\\n*`, "g");
	return content.replace(regex, "\n");
}
//#endregion
//#region electron/services/store.ts
var STORE_DIR = app?.getPath?.("userData") || ".";
var STORE_FILE = path.join(STORE_DIR, "focusai-data.json");
var DEFAULT_DATA = {
	sessions: [],
	settings: {
		aiProvider: "ollama",
		apiKeys: {},
		ollamaModel: "llama3.2:1b",
		hardcoreMode: false,
		blockedDomains: [
			"reddit.com",
			"youtube.com",
			"instagram.com",
			"tiktok.com",
			"twitter.com",
			"x.com"
		],
		breakReminders: true,
		breakIntervalMinutes: 45
	},
	dailyStats: {}
};
var cache = null;
async function loadStore() {
	if (cache) return cache;
	try {
		const raw = await readFile(STORE_FILE, "utf-8");
		cache = {
			...DEFAULT_DATA,
			...JSON.parse(raw)
		};
	} catch {
		cache = { ...DEFAULT_DATA };
	}
	return cache;
}
async function saveStore(data) {
	cache = data;
	try {
		await mkdir(path.dirname(STORE_FILE), { recursive: true });
		await writeFile(STORE_FILE, JSON.stringify(data, null, 2), "utf-8");
	} catch (err) {
		console.error("Failed to save store:", err);
	}
}
async function getSettings() {
	return (await loadStore()).settings;
}
async function saveSettings(settings) {
	const store = await loadStore();
	store.settings = settings;
	await saveStore(store);
}
async function addSession(session) {
	const store = await loadStore();
	store.sessions.push(session);
	if (store.sessions.length > 200) store.sessions = store.sessions.slice(-200);
	const dateKey = new Date(session.startTime).toISOString().split("T")[0];
	const existing = store.dailyStats[dateKey] || {
		focusScore: 0,
		totalMinutes: 0,
		sessions: 0,
		distractions: 0
	};
	existing.sessions += 1;
	existing.totalMinutes += Math.round((session.endTime - session.startTime) / 6e4);
	existing.distractions += session.distractions;
	existing.focusScore = Math.round((existing.focusScore * (existing.sessions - 1) + session.avgFocusScore) / existing.sessions);
	store.dailyStats[dateKey] = existing;
	await saveStore(store);
}
async function getSessionHistory() {
	return (await loadStore()).sessions;
}
async function getDailyStats(days = 7) {
	const store = await loadStore();
	const result = [];
	for (let i = days - 1; i >= 0; i--) {
		const d = /* @__PURE__ */ new Date();
		d.setDate(d.getDate() - i);
		const key = d.toISOString().split("T")[0];
		const stats = store.dailyStats[key] || {
			focusScore: 0,
			totalMinutes: 0,
			sessions: 0,
			distractions: 0
		};
		result.push({
			date: key,
			...stats
		});
	}
	return result;
}
//#endregion
//#region electron/main.ts
var __dirname = path.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path.join(__dirname, "..");
var VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
var MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
var RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
var win;
var telemetry = new TelemetryService(3e3);
var burnout = new BurnoutDetector();
var activeSession = null;
function createWindow() {
	win = new BrowserWindow({
		width: 1280,
		height: 860,
		minWidth: 900,
		minHeight: 600,
		titleBarStyle: "default",
		backgroundColor: "#07070e",
		webPreferences: {
			preload: path.join(__dirname, "preload.mjs"),
			nodeIntegration: false,
			contextIsolation: true
		}
	});
	win.webContents.openDevTools();
	console.log("[FocusAI] Preload path:", path.join(__dirname, "preload.mjs"));
	console.log("[FocusAI] VITE_DEV_SERVER_URL:", VITE_DEV_SERVER_URL);
	if (VITE_DEV_SERVER_URL) win.loadURL(VITE_DEV_SERVER_URL);
	else win.loadFile(path.join(RENDERER_DIST, "index.html"));
	telemetry.start();
	console.log("[FocusAI] Telemetry started");
	telemetry.onUpdate((info) => {
		burnout.recordSwitch(info.process);
		if (win) burnout.sendWarning(win);
		win?.webContents.send("active-window", info);
	});
}
ipcMain.handle("get-active-window", async () => {
	const { getActiveWindow } = await import("./telemetry-hopR0e3y.js").then((n) => n.n);
	return getActiveWindow();
});
ipcMain.handle("check-ollama", async () => {
	const available = await checkOllamaAvailable();
	return {
		available,
		models: available ? await getOllamaModels() : []
	};
});
ipcMain.handle("start-session", async (_e, data) => {
	console.log("[FocusAI] START SESSION:", data);
	const settings = await getSettings();
	console.log("[FocusAI] AI Provider:", settings.aiProvider, "| Ollama model:", settings.ollamaModel);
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
		analysisInterval: null
	};
	if (settings.hardcoreMode) await blockDomains(settings.blockedDomains);
	activeSession.analysisInterval = setInterval(async () => {
		if (!activeSession || activeSession.paused) return;
		const history = telemetry.getHistory();
		console.log("[FocusAI] Telemetry history length:", history.length);
		const latest = history[history.length - 1];
		if (!latest) {
			console.log("[FocusAI] No telemetry data yet");
			return;
		}
		console.log("[FocusAI] Analyzing:", latest.process, "|", latest.title.slice(0, 50));
		const result = await analyzeFocus({
			id: settings.aiProvider === "local" ? "ollama" : settings.aiProvider,
			apiKey: settings.apiKeys[settings.aiProvider],
			model: settings.ollamaModel
		}, activeSession.goal, latest.title, latest.process);
		console.log("[FocusAI] AI Result:", JSON.stringify(result));
		activeSession.focusScores.push(result.focusScore);
		activeSession.appLog.push({
			process: latest.process,
			title: latest.title,
			category: result.category,
			timestamp: Date.now()
		});
		if (result.category === "distraction") activeSession.distractions++;
		const payload = {
			...result,
			sessionElapsed: Math.floor((Date.now() - activeSession.startTime) / 1e3),
			avgScore: activeSession.focusScores.length > 0 ? Math.round(activeSession.focusScores.reduce((a, b) => a + b, 0) / activeSession.focusScores.length) : 0,
			distractions: activeSession.distractions,
			currentWindow: {
				title: latest.title,
				process: latest.process
			}
		};
		console.log("[FocusAI] Sending to renderer:", JSON.stringify(payload).slice(0, 200));
		win?.webContents.send("focus-update", payload);
	}, 1e4);
	return {
		id: activeSession.id,
		started: true
	};
});
ipcMain.handle("pause-session", async () => {
	if (activeSession) {
		activeSession.paused = !activeSession.paused;
		return { paused: activeSession.paused };
	}
	return { paused: false };
});
ipcMain.handle("stop-session", async () => {
	if (!activeSession) return { stopped: false };
	if (activeSession.analysisInterval) clearInterval(activeSession.analysisInterval);
	if ((await getSettings()).hardcoreMode) await unblockDomains();
	const avgScore = activeSession.focusScores.length > 0 ? Math.round(activeSession.focusScores.reduce((a, b) => a + b, 0) / activeSession.focusScores.length) : 0;
	await addSession({
		id: activeSession.id,
		goal: activeSession.goal,
		mode: activeSession.mode,
		startTime: activeSession.startTime,
		endTime: Date.now(),
		focusScores: activeSession.focusScores,
		avgFocusScore: avgScore,
		distractions: activeSession.distractions,
		appLog: activeSession.appLog
	});
	const result = {
		stopped: true,
		avgScore,
		distractions: activeSession.distractions
	};
	activeSession = null;
	return result;
});
ipcMain.handle("get-settings", async () => getSettings());
ipcMain.handle("save-settings", async (_e, settings) => {
	await saveSettings(settings);
	return { saved: true };
});
ipcMain.handle("get-session-history", async () => getSessionHistory());
ipcMain.handle("get-daily-stats", async (_e, days = 7) => getDailyStats(days));
ipcMain.handle("enable-hardcore-mode", async (_e, domains) => blockDomains(domains));
ipcMain.handle("disable-hardcore-mode", async () => unblockDomains());
app.on("window-all-closed", () => {
	telemetry.stop();
	if (activeSession?.analysisInterval) clearInterval(activeSession.analysisInterval);
	if (process.platform !== "darwin") {
		app.quit();
		win = null;
	}
});
app.on("activate", () => {
	if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
app.whenReady().then(createWindow);
//#endregion
export { MAIN_DIST, RENDERER_DIST, VITE_DEV_SERVER_URL };
