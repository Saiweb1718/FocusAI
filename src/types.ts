export interface SessionData {
  id: string;
  goal: string;
  mode: 'deep' | 'creative' | 'recovery';
  startTime: number;
  endTime: number | null;
  duration: number; // minutes
  focusScore: number; // 0-100
  distractions: number;
  appBreakdown: AppUsage[];
  status: 'active' | 'paused' | 'completed' | 'abandoned';
}

export interface AppUsage {
  name: string;
  process: string;
  duration: number; // seconds
  category: 'productive' | 'neutral' | 'distraction';
  icon?: string;
}

export interface FocusEvent {
  id: string;
  timestamp: number;
  type: 'session_start' | 'session_end' | 'distraction' | 'milestone' | 'break' | 'burnout_warning';
  message: string;
  score?: number;
}

export interface DayStats {
  date: string;
  focusScore: number;
  distractionLoad: number;
  totalFocusMinutes: number;
  sessions: number;
}

export interface HeatmapCell {
  day: string; // Mon, Tue, ...
  hour: number; // 0-23
  intensity: number; // 0-100
}

export interface AIProvider {
  id: 'local' | 'openai' | 'claude' | 'gemini';
  name: string;
  description: string;
  apiKey?: string;
  enabled: boolean;
}

export interface AppSettings {
  aiProvider: AIProvider['id'];
  providers: AIProvider[];
  hardcoreMode: boolean;
  blockedDomains: string[];
  breakReminders: boolean;
  breakIntervalMinutes: number;
  theme: 'dark' | 'light';
}

export interface Milestone {
  threshold: number;
  label: string;
  emoji: string;
  unlocked: boolean;
}
