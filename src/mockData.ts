import type { DayStats, HeatmapCell, FocusEvent, Milestone, AppSettings } from './types';

let idCounter = 0;
const uid = () => `evt-${Date.now()}-${++idCounter}`;

export function generateWeeklyTrend(): DayStats[] {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return days.map((d, i) => ({
    date: d,
    focusScore: Math.round(40 + Math.random() * 50 + (i < 5 ? 10 : 0)),
    distractionLoad: Math.round(10 + Math.random() * 35),
    totalFocusMinutes: Math.round(60 + Math.random() * 240),
    sessions: Math.round(1 + Math.random() * 4),
  }));
}

export function generateHeatmap(): HeatmapCell[] {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const cells: HeatmapCell[] = [];
  for (const day of days) {
    for (let hour = 6; hour <= 22; hour++) {
      const isWeekday = !['Sat', 'Sun'].includes(day);
      const isPeak = hour >= 9 && hour <= 11;
      const base = isWeekday ? 30 : 10;
      const peak = isPeak && isWeekday ? 40 : 0;
      cells.push({ day, hour, intensity: Math.min(100, Math.round(base + peak + Math.random() * 30)) });
    }
  }
  return cells;
}

export function generateTimeline(): FocusEvent[] {
  const now = Date.now();
  return [
    { id: uid(), timestamp: now - 300000, type: 'session_start', message: 'Deep Work session started — "Build dashboard UI"' },
    { id: uid(), timestamp: now - 240000, type: 'milestone', message: '🔥 20% focus reached', score: 20 },
    { id: uid(), timestamp: now - 180000, type: 'distraction', message: 'Distraction intercepted: Reddit (blocked)' },
    { id: uid(), timestamp: now - 120000, type: 'milestone', message: '🚀 50% satisfaction reached', score: 50 },
    { id: uid(), timestamp: now - 90000, type: 'burnout_warning', message: 'Context-switching detected — consider a break' },
    { id: uid(), timestamp: now - 60000, type: 'break', message: 'Smart break taken — 5 minutes' },
    { id: uid(), timestamp: now - 30000, type: 'milestone', message: '🎯 80% satisfaction reached', score: 80 },
  ];
}

export const defaultMilestones: Milestone[] = [
  { threshold: 20, label: 'Warming Up', emoji: '🔥', unlocked: false },
  { threshold: 50, label: 'Flow State', emoji: '🚀', unlocked: false },
  { threshold: 80, label: 'On Fire', emoji: '🎯', unlocked: false },
  { threshold: 100, label: 'Legendary', emoji: '👑', unlocked: false },
];

export const defaultSettings: AppSettings = {
  aiProvider: 'local',
  providers: [
    { id: 'local', name: 'Ollama (Local LLM)', description: 'Runs models locally via Ollama. Zero cloud dependency, full privacy.', enabled: true },
    { id: 'openai', name: 'ChatGPT (OpenAI)', description: 'Uses your own OpenAI API key.', enabled: false },
    { id: 'claude', name: 'Claude (Anthropic)', description: 'Uses your own Anthropic API key.', enabled: false },
    { id: 'gemini', name: 'Gemini (Google)', description: 'Uses your own Google AI API key.', enabled: false },
  ],
  hardcoreMode: false,
  blockedDomains: ['reddit.com', 'youtube.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com'],
  breakReminders: true,
  breakIntervalMinutes: 45,
  theme: 'dark',
};
