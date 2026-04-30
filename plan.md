# FocusAI — Complete Project Plan
> **Stack:** Electron.js + React (Vite) + TypeScript  
> **Updated:** 2026-04-30 | Expert-level audit + completion roadmap

---

## Current Status at a Glance

| Area | Status | Notes |
|------|--------|-------|
| Electron shell & window | ✅ Working | |
| Active window tracking | ✅ Working | PowerShell poller |
| Session management (IPC) | ✅ Working | start/pause/stop |
| Persistent storage | ✅ Working | JSON file-based |
| Rule-based classifier | ✅ Working | 218 lines, solid |
| AI router architecture | ✅ Wired | Hybrid rule→LLM |
| Burnout detector | ✅ Working | IPC fires OK |
| Hardcore mode | ✅ Written | Needs admin check |
| React UI / animations | ✅ Working | Full dark theme |
| Flow Meter + confetti | ✅ Working | Milestone triggers |
| **Ollama integration** | ⚠️ Partially working | Runs but poor accuracy |
| **API key → backend bridge** | ❌ BROKEN | Critical schema mismatch |
| Analytics → real data | ❌ BROKEN | Stuck on mockData.ts |
| Desktop notifications | ❌ Missing | |
| Calendar / wearable sync | ❌ Not started | Post-MVP |

---

## 🔴 CRITICAL BUGS (Must Fix First)

### Bug 1 — API Key is Saved But Never Reaches the AI Call
**Root cause (confirmed by code audit):**

The UI (`App.tsx` → `mockData.ts` → `defaultSettings`) stores API keys here:
```
settings.providers[].apiKey     ← what the UI writes
```

But `main.ts` (line 127) reads them from:
```
settings.apiKeys[settings.aiProvider]  ← what the backend reads
```

These are **two completely different object shapes**. When you type a key in Settings and hit Save, `saveSettings()` is called with the UI's `AppSettings` object — but the backend's `store.ts` schema expects `{ apiKeys: { openai: "...", claude: "..." } }`. The key is written to the wrong field and silently discarded.

**Also:** The UI's `aiProvider` is set to `'local'` by default, but `main.ts` maps `'local'` → `'ollama'` with a cast — this is inconsistent and fragile.

**Fix:** Unify the settings schema. One source of truth in `store.ts`. The UI must save and read from the exact same shape.

---

### Bug 2 — Ollama Works but Classification is Inaccurate
**Root cause (confirmed by code audit):**

The classifier (`classifier.ts`) runs **first** with a threshold of ≥80 confidence. If it hits, the Ollama call never fires. But the rule engine has **over-broad productive matches** — e.g., VS Code, PowerShell, and all terminals are hardcoded as `confidence: 90`. So if you're writing random text in VS Code that has nothing to do with your goal, it still scores `productive = 90`. Ollama never gets to correct it.

Additionally, the Ollama prompt is good but uses `llama3.2:1b` — a 1-billion-parameter model that is genuinely too small for nuanced classification. It hallucinates or returns poorly-structured JSON frequently.

**Fixes:**
1. Lower rule confidence for generic productive apps (VS Code, Terminal) to ~65 so Ollama can override.
2. Upgrade default model to `llama3.2:3b` or `llama3.1:8b` — both run locally and are dramatically better.
3. Add a structured JSON schema to the Ollama prompt using `format: "json"` in the API call.
4. Increase analysis interval from 10s back to 15s to give the model time to respond.

---

### Bug 3 — Analytics Page Hardcoded to mockData.ts
**Root cause:** `App.tsx` line 399 initializes `trendData` with `generateWeeklyTrend()` (random data) and never calls `window.electronAPI.getDailyStats()`. Real session data is saved to store but never fetched or displayed.

**Fix:** On Analytics page mount, call `getDailyStats(7)` and replace mock data.

---

### Bug 4 — Settings are Never Persisted to the Backend
**Root cause:** The Settings page calls `setSettings(...)` which only updates local React state. `saveSettings()` is never called — there's no Save button that invokes `window.electronAPI.saveSettings(...)`. So every time you restart the app, all settings reset.

**Fix:** Add a "Save Settings" button that calls `electronAPI.saveSettings()` with the unified schema.

---

## ✅ What Is Actually Working (Verified by Code)

### Electron Shell
- `BrowserWindow` configured correctly — dark bg, min-size, context isolation, preload path.
- Dev server hot-reload via `VITE_DEV_SERVER_URL` works.
- All IPC channels wired correctly in `preload.ts`.

### Active Window Tracking
- PowerShell script (`get-window.ps1`) runs every 3 seconds.
- `TelemetryService` accumulates history (capped at 1000, trims to 500).
- `active-window` events push live to renderer — the "Active Window" display in the UI updates correctly.
- `BurnoutDetector` threshold (8 switches/60s) fires `burnout-warning` IPC — UI shows the alert banner.

### Session Lifecycle
- `start-session` → creates `activeSession`, optional hardcore blocking, starts 10s analysis interval.
- `pause-session` → flips `paused` flag, analysis ticks skip correctly.
- `stop-session` → clears interval, saves session to store, returns avg score and distractions.
- Session data accumulates in `focusai-data.json` in Electron's `userData` directory.

### Rule-Based Classifier
- 218-line classifier handles: known productive apps, distraction apps, browser deep-title analysis, YouTube special-casing, goal keyword matching.
- Works well for clear cases (VS Code = productive, Instagram = distraction).
- Weaknesses: too-high confidence on generic productive apps, misses goal-specificity.

### Ollama Integration
- HTTP calls to `localhost:11434` work when Ollama is running.
- JSON extraction from response is robust (balanced brace parser).
- `checkOllamaAvailable()` correctly gates the call.
- UI shows Ollama status in Settings (green/red banner).
- **Problem:** model is too small + rule engine intercepts before Ollama runs for known apps.

### React UI
- Sidebar navigation (Dashboard / Analytics / Settings).
- `FlowMeter` circular SVG ring animates with `focusScore`.
- `SatisfactionBar` fills and pulses on score changes.
- Milestone confetti fires correctly at 20/50/80/100%.
- `Timeline` shows live AI events during session.
- Settings page shows Ollama status, provider cards, API key inputs.

---

## 📋 Completion Roadmap (Phased)

### Phase 1 — Fix Critical Bugs (Do This Week)

#### 1A. Fix the Settings Schema Mismatch (API Key Bug)
- **Files:** `src/mockData.ts`, `src/types.ts`, `electron/services/store.ts`, `src/App.tsx`, `electron/main.ts`
- Rewrite `AppSettings` in `types.ts` to use a single flat shape:
  ```ts
  interface AppSettings {
    aiProvider: 'local' | 'openai' | 'claude' | 'gemini';
    apiKeys: { openai: string; claude: string; gemini: string };
    ollamaModel: string;
    hardcoreMode: boolean;
    blockedDomains: string[];
    breakReminders: boolean;
    breakIntervalMinutes: number;
  }
  ```
- Update `store.ts` `DEFAULT_DATA` to match.
- Update `App.tsx` Settings UI to use `settings.apiKeys[provider]` for input fields.
- Add a "Save Settings" button that calls `electronAPI.saveSettings(settings)`.
- In `main.ts`, remove the fragile `local` → `ollama` cast. Use `aiProvider` directly.

#### 1B. Improve Ollama Accuracy
- **File:** `electron/services/classifier.ts`
  - Reduce confidence for generic productive apps (VS Code, Terminal) from 90 → 65 so Ollama can override when the goal doesn't match.
  - Add goal-awareness: if a productive app's window title doesn't mention any goal keyword, confidence stays at 65.
- **File:** `electron/services/ollama.ts`
  - Change default model from `llama3.2:1b` → `llama3.2:3b` (better accuracy, still fast locally).
  - Add `"format": "json"` to the API call body (Ollama native JSON mode — eliminates parsing failures).
  - Improve prompt: add explicit examples for "coding goal but on YouTube" vs "coding goal in VS Code".
  - Increase timeout from 15s → 25s.
- **File:** `electron/main.ts`
  - Change analysis interval from 10s → 20s (gives model time + reduces CPU load).

#### 1C. Wire Analytics to Real Data
- **File:** `src/App.tsx`
  - On Analytics page mount (`useEffect` with `page === 'analytics'`), call `electronAPI.getDailyStats(7)`.
  - Transform the returned `{ date, focusScore, totalMinutes, sessions, distractions }[]` into `DayStats[]` for `TrendChart`.
  - Build `heatmapData` from session `appLog` timestamps (hour-of-day bucketing).
  - Show real session count, total focus time, and avg score in `StatsRow`.

#### 1D. Save Settings on Change
- Add a "Save & Apply" button in SettingsPage.
- On click: call `electronAPI.saveSettings(settings)` with the unified schema.
- Show a success/error toast for 3 seconds.
- On Settings page load, call `electronAPI.getSettings()` to hydrate from persisted store.

---

### Phase 2 — Intelligence Upgrade (Next 2 Weeks)

#### 2A. Smarter Ollama Prompt Engineering
- Chain-of-thought style: ask the model to reason step-by-step before giving JSON.
- Add few-shot examples inline in the prompt:
  - "VS Code, title: 'App.tsx — FocusAI' → productive (exact goal match)"
  - "VS Code, title: 'random_notes.txt' → neutral (unrelated)"
  - "Chrome, title: 'Twitter' → distraction"
- Log all Ollama decisions to a local debug file to identify accuracy patterns.

#### 2B. Cloud AI Validation & Testing
- Test each provider with a real key (OpenAI, Claude, Gemini) end-to-end.
- Add proper HTTP error handling in `cloudLLM.ts` — currently `data.choices?.[0]` silently returns empty string on 401/429 errors.
- Add API key validation: on save, make a cheap test call (e.g., 1-token completion) and report pass/fail.
- Claude model update: `claude-3-haiku-20240307` → `claude-3-5-haiku-20241022` (latest, same price, smarter).
- OpenAI: confirm `gpt-4o-mini` is accessible with user's key tier.

#### 2C. Distraction Intervention (10-second Delay)
- When `category === 'distraction'` is detected:
  - Show a full-overlay countdown in the renderer: "You're heading off-task. Redirecting in 10s..."
  - If hardcore mode is off, it's just a soft nudge (can dismiss).
  - If hardcore mode is on, the app can optionally minimize/overlay the distraction app.
- Track how many interventions the user bypassed vs. heeded.

#### 2D. Desktop Notifications
- Use Electron's built-in `new Notification(...)` API in `main.ts`.
- Fire notifications for: break reminders (every N minutes), burnout warnings, milestone completions.
- Respect the `breakReminders` setting.
- Add a "do not disturb during deep work" option (suppress all non-critical notifications).

---

### Phase 3 — Polish & Gamification (Weeks 3–4)

#### 3A. Streak Tracking
- Track consecutive days with ≥1 session in `store.ts`.
- Display in `StatsRow` from real data (currently hardcoded `streak={4}`).
- Animate streak milestone: "🔥 7-day streak!" with confetti.

#### 3B. Unlockable Themes & Badges
- Define 6 badge types: Early Bird, Night Owl, Marathon, Consistent, Distraction-Free, Legendary.
- Award badges based on session history in `store.ts`.
- Show badge collection in a new "Achievements" panel on Analytics page.
- Theme unlocks: at 80% satisfaction, switch to an "aurora" color variant.

#### 3C. Weekly AI Summary
- Every Sunday (or on demand), generate a coaching summary using the selected LLM provider:
  - "Your peak focus window was 9–11 AM. You averaged 72% focus. Your top distraction was YouTube."
- Display in a collapsible card on the Dashboard.
- Requires: real session data (Phase 1C complete), working LLM (Phase 1A/2B complete).

#### 3D. Session Report Card
- On session end (`stop-session`), show a modal with:
  - Duration, avg focus score, distractions count, top productive apps, top distraction apps.
  - A grade: S/A/B/C/F based on avg score.
  - XP earned (gamification points).

---

### Phase 4 — Integrations & Scale (Month 2+)

#### 4A. Google / Outlook Calendar Sync
- Read today's calendar events via Google Calendar API or MSAL (Microsoft).
- Auto-suggest focus sessions around free blocks.
- Auto-start sessions when a calendar event labeled "Focus" begins.

#### 4B. Wearable Data (Energy-Aware Scheduling)
- Pull HRV / readiness score from Oura or Whoop API.
- Adjust suggested focus session length based on energy level.
- "Low readiness today — recommend 25-min sprints instead of 90-min blocks."

#### 4C. Multi-Device Sync via Supabase
- Set up Supabase project (free tier).
- On session end, push anonymized session record to Supabase.
- Pull history on other devices (mobile companion app).

#### 4D. Mobile Companion
- Simple React Native or Expo app.
- Shows today's focus score, streak, and send a "Start session" push notification.
- Syncs via Supabase.

---

## File Map (Annotated)

```
FocusAI/
├── electron/
│   ├── main.ts              ✅ Working | Bug: settings.apiKeys mismatch → fix in Phase 1A
│   ├── preload.ts           ✅ Complete | All IPC channels exposed
│   ├── scripts/
│   │   └── get-window.ps1   ✅ Working | Active window tracking via PowerShell
│   └── services/
│       ├── aiRouter.ts      ✅ Working | Hybrid routing logic is correct
│       ├── burnout.ts       ✅ Working | Threshold: 8 switches/60s
│       ├── classifier.ts    ⚠️ Fix in 1B | Confidence too high for generic apps
│       ├── cloudLLM.ts      ⚠️ Fix in 2B | HTTP calls written, not battle-tested
│       ├── hardcore.ts      ✅ Written  | Needs admin check UX
│       ├── ollama.ts        ⚠️ Fix in 1B | Works but model too small + no JSON mode
│       ├── store.ts         ⚠️ Fix in 1A | Schema conflicts with UI's AppSettings
│       └── telemetry.ts     ✅ Working  | 3s polling, 1000-entry history
└── src/
    ├── App.tsx              ⚠️ Fix in 1A/1C/1D | Schema mismatch, no Save button, mock data
    ├── index.css            ✅ Complete | Design system, animations, glassmorphism
    ├── mockData.ts          ⚠️ Fix in 1A | defaultSettings uses wrong schema
    └── types.ts             ⚠️ Fix in 1A | AppSettings needs to match store.ts schema
```

---

## Priority Order for Next Session

1. **Fix `types.ts` + `mockData.ts` + `store.ts`** — Align schemas (30 min)
2. **Fix `App.tsx` Settings UI** — Save button, load from backend, correct field mapping (30 min)
3. **Fix `main.ts`** — Read `apiKeys` correctly, remove `local` cast (15 min)
4. **Fix `classifier.ts`** — Lower confidence on generic productive apps (20 min)
5. **Fix `ollama.ts`** — Add JSON mode, upgrade model, better prompt (20 min)
6. **Fix `App.tsx` Analytics** — Fetch real stats on page mount (30 min)
7. **Test end-to-end** — Start session, type a key, confirm it reaches the AI call (20 min)

**Total estimated time: ~3 hours to complete Phase 1.**

---

*This document is the single source of truth for FocusAI development. Update as tasks are completed.*
