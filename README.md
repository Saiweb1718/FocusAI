# FocusAI — AI-Powered Focus & Productivity Companion

> A privacy-first Windows desktop application that monitors your work sessions in real time, classifies activity using a hybrid rule-based + LLM pipeline, and delivers personalized productivity insights — all powered by local AI models (Ollama) with optional cloud LLM fallback (Claude, OpenAI, Grok).

**Status:** Active Development · ~80% Complete · Phase 1 (critical bug fixes) in progress

---

## What It Does

Most productivity apps track time. FocusAI tracks *attention*.

Every 20 seconds, FocusAI samples your active window, classifies it as **productive**, **neutral**, or **distraction** relative to your stated goal, and updates a real-time **Focus Flow Meter**. Over a session, it detects burnout patterns (rapid context switching), fires intervention alerts, and builds a behavioral dataset of your work habits.

At the end of a session you get a **Report Card** — grade, XP earned, distraction breakdown, and a streak update.

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                   Electron Main Process              │
│                                                      │
│  PowerShell Poller (3s)                              │
│       │                                              │
│       ▼                                              │
│  TelemetryService ──► BurnoutDetector (8 sw/60s)    │
│       │                                              │
│       ▼                                              │
│  ┌─────────────── AI Router ───────────────────┐    │
│  │                                             │    │
│  │  Rule Classifier ──► confidence ≥ 80?       │    │
│  │       │ NO                  │ YES           │    │
│  │       ▼                     ▼               │    │
│  │  LLM Pipeline           Use rule result     │    │
│  │  (Ollama local /                            │    │
│  │   Claude / OpenAI)                          │    │
│  └─────────────────────────────────────────────┘    │
│       │                                              │
│       ▼                                              │
│  Session Store (JSON) ◄── IPC ──► React UI          │
└─────────────────────────────────────────────────────┘
```

**Key design decisions:**
- **Hybrid classifier first:** Rule engine (218 rules) handles known apps with high confidence. LLM only runs for ambiguous cases — keeps latency low and local CPU usage minimal.
- **Offline-first:** Ollama runs entirely on-device. No data leaves the machine unless you explicitly configure a cloud key.
- **Structured LLM output:** Prompts enforce JSON schema (`{ category, confidence, reasoning }`). Balanced-brace parser handles malformed responses gracefully.

---

## AI & ML Components

### 1. Rule-Based Classifier (`electron/services/classifier.ts`)
- 218-line classifier with domain-specific heuristics
- Handles: known productive apps, known distraction apps, browser deep-title parsing, YouTube special-casing, goal keyword matching
- Outputs: `{ category, confidence, reason }` — confidence gates LLM escalation

### 2. Ollama Local LLM Integration (`electron/services/ollama.ts`)
- Calls `localhost:11434` — fully offline inference
- Default model: `llama3.2:3b` (upgrading from 1b for better accuracy)
- Native JSON mode (`"format": "json"`) eliminates parsing failures
- Availability check gates calls gracefully when Ollama isn't running

### 3. Cloud LLM Fallback (`electron/services/cloudLLM.ts`)
- Supports **Anthropic Claude** (`claude-3-5-haiku`), **OpenAI** (`gpt-4o-mini`), **Grok**
- Identical prompt contract as Ollama — same JSON schema output
- API keys stored locally, never transmitted except to the chosen provider

### 4. Burnout Detector (`electron/services/burnout.ts`)
- Sliding-window context-switch counter (threshold: 8 switches / 60 seconds)
- Fires `burnout-warning` IPC event → UI shows intervention banner
- Configurable threshold per user

### 5. AI Router (`electron/services/aiRouter.ts`)
- Hybrid routing: rule result → confidence check → LLM escalation if needed
- Logs all routing decisions for offline accuracy analysis

---

## Tech Stack

| Layer | Technology |
|---|---|
| Desktop Shell | Electron.js |
| Frontend | React 18 + TypeScript + Vite |
| Styling | CSS (glassmorphism dark theme, SVG animations) |
| Local AI | Ollama (`llama3.2:3b`) |
| Cloud AI | Anthropic Claude API, OpenAI API, Grok API |
| Storage | JSON file store via Electron `userData` |
| OS Integration | PowerShell (`get-window.ps1`) for active window tracking |

---

## Features

### Working (Verified)
- **Active window tracking** — PowerShell polls every 3s, title + process name captured
- **Hybrid AI classification** — Rule engine + Ollama local LLM in cascade
- **Session lifecycle** — Start / pause / stop with persistent storage
- **Burnout detection** — Rapid context-switch detection with IPC alerts
- **Focus Flow Meter** — Animated SVG ring showing real-time focus score (0–100)
- **Satisfaction Bar** — Pulses and fills with focus score changes
- **Milestone confetti** — Fires at 20 / 50 / 80 / 100% milestones
- **Hardcore mode** — Written, pending admin privilege check
- **Session history** — All sessions persisted to local JSON store
- **Dark UI** — Full glassmorphism theme with smooth animations

### In Progress (Phase 1)
- [ ] Settings schema unification (API key routing bug fix)
- [ ] Analytics wired to real session data (currently mock)
- [ ] Settings persistence across restarts
- [ ] Ollama accuracy improvements (confidence threshold tuning)

### Planned (Phase 2–3)
- [ ] Weekly AI coaching summary (LLM-generated, based on session history)
- [ ] Session Report Card (grade, XP, distraction breakdown)
- [ ] Desktop notifications (break reminders, burnout alerts)
- [ ] Streak tracking + badge system
- [ ] Google Calendar sync

---

## Project Structure

```
FocusAI/
├── electron/
│   ├── main.ts              # Electron main process, IPC handlers
│   ├── preload.ts           # Context bridge — all IPC channels exposed
│   ├── scripts/
│   │   └── get-window.ps1   # Active window polling (PowerShell)
│   └── services/
│       ├── aiRouter.ts      # Hybrid rule→LLM routing logic
│       ├── burnout.ts       # Context-switch burnout detection
│       ├── classifier.ts    # Rule-based activity classifier (218 lines)
│       ├── cloudLLM.ts      # Claude / OpenAI / Grok API integration
│       ├── hardcore.ts      # Distraction blocking (hardcore mode)
│       ├── ollama.ts        # Local Ollama LLM integration
│       ├── store.ts         # Persistent JSON store
│       └── telemetry.ts     # Session telemetry, 1000-entry history
└── src/
    ├── App.tsx              # Main React app, all IPC calls, page routing
    ├── index.css            # Design system, glassmorphism, animations
    ├── mockData.ts          # Default settings and seed data
    └── types.ts             # Full TypeScript type definitions
```

---

## Running Locally

**Prerequisites:** Node.js 18+, npm, Windows (PowerShell required for window tracking)

```bash
# Clone
git clone https://github.com/Saiweb1718/FocusAI.git
cd FocusAI

# Install
npm install

# Run in development
npm run dev
```

**Optional (for local AI):** Install [Ollama](https://ollama.com) and pull `llama3.2:3b`:
```bash
ollama pull llama3.2:3b
```

**Optional (for cloud AI):** Add your API key in Settings → AI Provider. Supports Claude, OpenAI, and Grok.

---

## Why I Built This

Productivity apps treat all screen time as equal. They don't know if you're writing production code in VS Code or watching unrelated YouTube. FocusAI uses an LLM to understand *context* — not just what app is open, but whether what you're doing actually matches your stated goal.

The project also serves as a personal exploration of hybrid AI systems: when to use a fast, deterministic rule engine vs. when to escalate to a slower but context-aware language model. That tradeoff — latency vs. accuracy vs. privacy — is at the core of practical ML system design.

---

## Author

**Saideep Sriram** · [LinkedIn](https://www.linkedin.com/in/saideep-sriram-in/) · [GitHub](https://github.com/Saiweb1718)

B.Tech Information Technology · VNR Vignana Jyothi Institute of Engineering & Technology (2023–2027)
