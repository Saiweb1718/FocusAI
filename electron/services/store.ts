// Data Store — Persists session data and settings using electron-store

interface SessionRecord {
  id: string;
  goal: string;
  mode: string;
  startTime: number;
  endTime: number;
  focusScores: number[];
  avgFocusScore: number;
  distractions: number;
  appLog: { process: string; title: string; category: string; timestamp: number }[];
}

interface StoreSchema {
  sessions: SessionRecord[];
  settings: {
    aiProvider: string;
    apiKeys: Record<string, string>;
    ollamaModel: string;
    hardcoreMode: boolean;
    blockedDomains: string[];
    breakReminders: boolean;
    breakIntervalMinutes: number;
  };
  dailyStats: Record<string, { focusScore: number; totalMinutes: number; sessions: number; distractions: number }>;
}

// We use a simple JSON file store since electron-store has ESM compatibility issues
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { app } from 'electron';
import path from 'node:path';

const STORE_DIR = app?.getPath?.('userData') || '.';
const STORE_FILE = path.join(STORE_DIR, 'focusai-data.json');

const DEFAULT_DATA: StoreSchema = {
  sessions: [],
  settings: {
    aiProvider: 'ollama',
    apiKeys: {},
    ollamaModel: 'llama3.2:1b',
    hardcoreMode: false,
    blockedDomains: ['reddit.com', 'youtube.com', 'instagram.com', 'tiktok.com', 'twitter.com', 'x.com'],
    breakReminders: true,
    breakIntervalMinutes: 45,
  },
  dailyStats: {},
};

let cache: StoreSchema | null = null;

export async function loadStore(): Promise<StoreSchema> {
  if (cache) return cache;
  try {
    const raw = await readFile(STORE_FILE, 'utf-8');
    cache = { ...DEFAULT_DATA, ...JSON.parse(raw) };
  } catch {
    cache = { ...DEFAULT_DATA };
  }
  return cache!;
}

export async function saveStore(data: StoreSchema): Promise<void> {
  cache = data;
  try {
    await mkdir(path.dirname(STORE_FILE), { recursive: true });
    await writeFile(STORE_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save store:', err);
  }
}

export async function getSettings() {
  const store = await loadStore();
  return store.settings;
}

export async function saveSettings(settings: StoreSchema['settings']) {
  const store = await loadStore();
  store.settings = settings;
  await saveStore(store);
}

export async function addSession(session: SessionRecord) {
  const store = await loadStore();
  store.sessions.push(session);
  // Keep last 200 sessions
  if (store.sessions.length > 200) store.sessions = store.sessions.slice(-200);

  // Update daily stats
  const dateKey = new Date(session.startTime).toISOString().split('T')[0];
  const existing = store.dailyStats[dateKey] || { focusScore: 0, totalMinutes: 0, sessions: 0, distractions: 0 };
  existing.sessions += 1;
  existing.totalMinutes += Math.round((session.endTime - session.startTime) / 60000);
  existing.distractions += session.distractions;
  existing.focusScore = Math.round((existing.focusScore * (existing.sessions - 1) + session.avgFocusScore) / existing.sessions);
  store.dailyStats[dateKey] = existing;

  await saveStore(store);
}

export async function getSessionHistory() {
  const store = await loadStore();
  return store.sessions;
}

export async function getDailyStats(days = 7) {
  const store = await loadStore();
  const result: { date: string; focusScore: number; totalMinutes: number; sessions: number; distractions: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split('T')[0];
    const stats = store.dailyStats[key] || { focusScore: 0, totalMinutes: 0, sessions: 0, distractions: 0 };
    result.push({ date: key, ...stats });
  }
  return result;
}
