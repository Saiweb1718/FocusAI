import { useState, useEffect, useCallback, useRef } from 'react';
import './index.css';
import { generateWeeklyTrend, generateHeatmap, generateTimeline, defaultMilestones, defaultSettings } from './mockData';
import type { DayStats, HeatmapCell, FocusEvent, Milestone, AppSettings } from './types';

// Electron IPC bridge (available when running in Electron)
declare global {
  interface Window {
    electronAPI?: {
      startSession: (goal: string, duration: number, mode: string) => Promise<any>;
      pauseSession: () => Promise<any>;
      stopSession: () => Promise<any>;
      checkOllama: () => Promise<{ available: boolean; models: string[] }>;
      getSettings: () => Promise<any>;
      saveSettings: (s: any) => Promise<any>;
      getSessionHistory: () => Promise<any>;
      getDailyStats: (days?: number) => Promise<any>;
      onFocusUpdate: (cb: (data: any) => void) => () => void;
      onBurnoutWarning: (cb: (data: any) => void) => () => void;
      onActiveWindow: (cb: (data: any) => void) => () => void;
    };
  }
}

const isElectron = !!window.electronAPI;

type Page = 'dashboard' | 'analytics' | 'settings';

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

/* ═══════════════════════════════════════════
   Sidebar
   ═══════════════════════════════════════════ */
function Sidebar({ page, setPage }: { page: Page; setPage: (p: Page) => void }) {
  const links: { id: Page; icon: string; label: string }[] = [
    { id: 'dashboard', icon: '◉', label: 'Dashboard' },
    { id: 'analytics', icon: '◫', label: 'Analytics' },
    { id: 'settings', icon: '⚙', label: 'Settings' },
  ];
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-dot">F</div>
        <h1>FocusAI</h1>
      </div>
      <span className="sidebar-label">Navigation</span>
      {links.map(l => (
        <button key={l.id} className={`sidebar-link ${page === l.id ? 'active' : ''}`} onClick={() => setPage(l.id)}>
          <span className="icon">{l.icon}</span>{l.label}
        </button>
      ))}
    </aside>
  );
}

/* ═══════════════════════════════════════════
   Flow Meter (circular ring)
   ═══════════════════════════════════════════ */
function FlowMeter({ score, timer }: { score: number; timer: string }) {
  const r = 72, circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;
  return (
    <div className="flow-meter-container">
      <div className="flow-ring-wrap">
        <svg viewBox="0 0 180 180" className="flow-ring-svg">
          <defs><linearGradient id="flowGradient" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#7c5cfc"/><stop offset="100%" stopColor="#34d399"/></linearGradient></defs>
          <circle cx="90" cy="90" r={r} className="flow-track"/>
          <circle cx="90" cy="90" r={r} className="flow-progress" strokeDasharray={circ} strokeDashoffset={offset}/>
        </svg>
        <div className="flow-center">
          <span className="score">{score}%</span>
          <span className="label">Satisfaction</span>
          <span className="timer">{timer}</span>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Satisfaction / Dopamine Bar
   ═══════════════════════════════════════════ */
function SatisfactionBar({ score, milestones }: { score: number; milestones: Milestone[] }) {
  const [pulse, setPulse] = useState(false);
  useEffect(() => {
    if (score > 0) { setPulse(true); const t = setTimeout(() => setPulse(false), 600); return () => clearTimeout(t); }
  }, [Math.floor(score / 10)]);

  const levelLabel = milestones.filter(m => m.unlocked).pop()?.label || 'Getting Started';
  return (
    <div className="satisfaction-bar-wrap">
      <div className="satisfaction-header">
        <h4>Dopamine Bar</h4>
        <span className="level-badge">{levelLabel}</span>
      </div>
      <div className="satisfaction-track">
        <div className={`satisfaction-fill ${pulse ? 'pulse' : ''}`} style={{ width: `${score}%` }}/>
      </div>
      <div className="milestone-markers">
        {milestones.map(m => (
          <div key={m.threshold} className={`milestone-dot ${m.unlocked ? 'unlocked' : ''}`}>
            <span className="dot"/>
            <span>{m.emoji} {m.threshold}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Goal Setter + Session Controls
   ═══════════════════════════════════════════ */
function GoalSetter({ onStart, onPause, onStop, isRunning, isPaused }: {
  onStart: (goal: string, duration: number, mode: string) => void;
  onPause: () => void; onStop: () => void; isRunning: boolean; isPaused: boolean;
}) {
  const [goal, setGoal] = useState('');
  const [duration, setDuration] = useState('45');
  const [mode, setMode] = useState('deep');
  return (
    <form className="goal-form" onSubmit={e => { e.preventDefault(); if (goal.trim()) onStart(goal, +duration, mode); }}>
      <div className="input-group">
        <label>What are you working on?</label>
        <input value={goal} onChange={e => setGoal(e.target.value)} placeholder="e.g. Build the dashboard UI..." disabled={isRunning}/>
      </div>
      <div className="input-row">
        <div className="input-group">
          <label>Mode</label>
          <select value={mode} onChange={e => setMode(e.target.value)} disabled={isRunning}>
            <option value="deep">Deep Work</option>
            <option value="creative">Creative Flow</option>
            <option value="recovery">Recovery Sprint</option>
          </select>
        </div>
        <div className="input-group">
          <label>Duration</label>
          <select value={duration} onChange={e => setDuration(e.target.value)} disabled={isRunning}>
            <option value="25">25 min</option>
            <option value="45">45 min</option>
            <option value="60">60 min</option>
            <option value="90">90 min</option>
          </select>
        </div>
      </div>
      <div className="btn-row">
        {!isRunning ? (
          <button className="btn btn-primary" type="submit">Start Session</button>
        ) : (
          <>
            <button className="btn btn-ghost" type="button" onClick={onPause}>{isPaused ? 'Resume' : 'Pause'}</button>
            <button className="btn btn-danger" type="button" onClick={onStop}>End Session</button>
          </>
        )}
      </div>
    </form>
  );
}

/* ═══════════════════════════════════════════
   Stats Row
   ═══════════════════════════════════════════ */
function StatsRow({ score, streak, sessions, focusMin }: { score: number; streak: number; sessions: number; focusMin: number }) {
  const stats = [
    { value: score, label: "Today's Score" },
    { value: `${streak} days`, label: 'Streak' },
    { value: sessions, label: 'Sessions' },
    { value: `${Math.floor(focusMin / 60)}h ${focusMin % 60}m`, label: 'Focus Time' },
  ];
  return (
    <div className="stats-row">
      {stats.map((s, i) => (
        <div className="stat-card" key={i}>
          <div className="stat-value">{s.value}</div>
          <div className="stat-label">{s.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Trend Chart (SVG bar chart)
   ═══════════════════════════════════════════ */
function TrendChart({ data }: { data: DayStats[] }) {
  const maxVal = 100;
  const barW = 30, gap = 50, padL = 40, padB = 30, h = 200;
  const chartW = padL + data.length * (barW + gap);
  return (
    <div className="chart-container">
      <svg viewBox={`0 0 ${chartW} ${h + padB}`} className="chart-svg">
        {data.map((d, i) => {
          const x = padL + i * (barW + gap);
          const focusH = (d.focusScore / maxVal) * h;
          const distH = (d.distractionLoad / maxVal) * h;
          return (
            <g key={i}>
              <rect className="chart-bar" x={x} y={h - focusH} width={barW / 2 - 2} height={focusH} rx={4} fill="#7c5cfc" opacity={0.85}/>
              <rect className="chart-bar" x={x + barW / 2 + 2} y={h - distH} width={barW / 2 - 2} height={distH} rx={4} fill="#f87171" opacity={0.6}/>
              <text x={x + barW / 2} y={h + 18} textAnchor="middle" fill="#555570" fontSize="11" fontFamily="Inter">{d.date}</text>
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        <span><span className="legend-swatch legend-focus"/> Focus Score</span>
        <span><span className="legend-swatch legend-distraction"/> Distraction Load</span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Heatmap
   ═══════════════════════════════════════════ */
function Heatmap({ data }: { data: HeatmapCell[] }) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const hours = Array.from({ length: 17 }, (_, i) => i + 6);
  const getCell = (day: string, hour: number) => data.find(c => c.day === day && c.hour === hour);
  const intensityColor = (v: number) => {
    if (v < 20) return 'rgba(124,92,252,0.08)';
    if (v < 40) return 'rgba(124,92,252,0.2)';
    if (v < 60) return 'rgba(124,92,252,0.4)';
    if (v < 80) return 'rgba(52,211,153,0.5)';
    return 'rgba(52,211,153,0.8)';
  };
  return (
    <div>
      <div className="heatmap-grid">
        <div/>
        {hours.map(h => <div key={h} className="heatmap-label" style={{ justifyContent: 'center', fontSize: '9px' }}>{h}:00</div>)}
        {days.map(day => (
          <>{/* Fragment key handled by outer map */}
            <div key={`label-${day}`} className="heatmap-label">{day}</div>
            {hours.map(h => {
              const cell = getCell(day, h);
              return <div key={`${day}-${h}`} className="heatmap-cell" style={{ background: intensityColor(cell?.intensity ?? 0) }} title={`${day} ${h}:00 — ${cell?.intensity ?? 0}%`}/>;
            })}
          </>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════
   Activity Timeline
   ═══════════════════════════════════════════ */
function Timeline({ events }: { events: FocusEvent[] }) {
  const iconClass = (t: string) => {
    if (t === 'session_start' || t === 'session_end') return 'start';
    if (t === 'milestone') return 'milestone';
    if (t === 'distraction') return 'distraction';
    if (t === 'burnout_warning') return 'warning';
    return 'breakev';
  };
  const iconEmoji = (t: string) => {
    if (t === 'session_start') return '▶';
    if (t === 'milestone') return '★';
    if (t === 'distraction') return '⚠';
    if (t === 'burnout_warning') return '🔥';
    return '☕';
  };
  return (
    <div className="timeline">
      {events.map(e => (
        <div className="timeline-item" key={e.id}>
          <div className={`timeline-icon ${iconClass(e.type)}`}>{iconEmoji(e.type)}</div>
          <div>
            <div className="timeline-msg">{e.message}</div>
            <div className="timeline-time">{new Date(e.timestamp).toLocaleTimeString()}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Settings Page
   ═══════════════════════════════════════════ */
function SettingsPage({ settings, setSettings }: { settings: AppSettings; setSettings: (s: AppSettings) => void }) {
  const [ollamaStatus, setOllamaStatus] = useState<{ available: boolean; models: string[] } | null>(null);

  useEffect(() => {
    if (isElectron) {
      window.electronAPI!.checkOllama().then(setOllamaStatus);
    }
  }, []);

  return (
    <div className="settings-grid">
      <div className="card">
        <p className="card-title">AI Provider</p>
        <h3>Choose your focus analysis engine</h3>

        {/* Ollama status indicator */}
        {isElectron && ollamaStatus && (
          <div style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: 12, background: ollamaStatus.available ? 'var(--green-glow)' : 'var(--red-glow)', fontSize: 13 }}>
            {ollamaStatus.available
              ? `✅ Ollama is running — ${ollamaStatus.models.length} model(s) available: ${ollamaStatus.models.slice(0, 3).join(', ')}`
              : '❌ Ollama is not running. Start it with `ollama serve` in your terminal.'}
          </div>
        )}
        {!isElectron && (
          <div style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: 12, background: 'rgba(251,191,36,0.12)', fontSize: 13, color: 'var(--amber)' }}>
            ⚡ Running in browser preview mode. Launch via Electron for real AI analysis.
          </div>
        )}

        {settings.providers.map(p => (
          <div key={p.id} className={`provider-card ${settings.aiProvider === p.id ? 'selected' : ''}`}
            onClick={() => setSettings({ ...settings, aiProvider: p.id })}>
            <div className="provider-radio"><div className="dot"/></div>
            <div className="provider-info">
              <h4>{p.name}</h4>
              <p>{p.description}</p>
              {p.id !== 'local' && settings.aiProvider === p.id && (
                <input className="api-key-input" placeholder={`Enter your ${p.name} API key...`}
                  value={p.apiKey || ''} onClick={e => e.stopPropagation()}
                  onChange={e => {
                    const providers = settings.providers.map(pr => pr.id === p.id ? { ...pr, apiKey: e.target.value } : pr);
                    setSettings({ ...settings, providers });
                  }}
                  style={{ background: 'var(--bg-input)', border: '1px solid var(--border)', borderRadius: '6px', padding: '8px 12px', color: 'var(--text-primary)', fontSize: '13px', fontFamily: 'inherit', outline: 'none', marginTop: '8px' }}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <p className="card-title">Proactive Features</p>
        <h3>Burnout detection & hardcore mode</h3>
        <div className="toggle-row">
          <div className="toggle-label">
            <h4>Smart Break Reminders</h4>
            <p>Detect context-switching fatigue and suggest breaks</p>
          </div>
          <button className={`toggle-switch ${settings.breakReminders ? 'on' : ''}`}
            onClick={() => setSettings({ ...settings, breakReminders: !settings.breakReminders })}/>
        </div>
        <div className="toggle-row">
          <div className="toggle-label">
            <h4>Hardcore Mode</h4>
            <p>Block distracting domains at the OS level during sessions</p>
          </div>
          <button className={`toggle-switch ${settings.hardcoreMode ? 'on' : ''}`}
            onClick={() => setSettings({ ...settings, hardcoreMode: !settings.hardcoreMode })}/>
        </div>
      </div>

      {settings.hardcoreMode && (
        <div className="card">
          <p className="card-title">Blocked Domains</p>
          <h3>These domains will be blocked during focus sessions</h3>
          <div className="domain-list">
            {settings.blockedDomains.map(d => (
              <div className="domain-chip" key={d}>
                {d}
                <span className="remove" onClick={() => setSettings({ ...settings, blockedDomains: settings.blockedDomains.filter(x => x !== d) })}>×</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Confetti burst
   ═══════════════════════════════════════════ */
function spawnConfetti() {
  const colors = ['#7c5cfc', '#34d399', '#fbbf24', '#f87171', '#60a5fa', '#a78bfa'];
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';
    el.style.left = `${30 + Math.random() * 40}%`;
    el.style.top = `${10 + Math.random() * 20}%`;
    el.style.background = colors[Math.floor(Math.random() * colors.length)];
    el.style.animationDuration = `${1 + Math.random() * 1}s`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }
}

/* ═══════════════════════════════════════════
   Main App
   ═══════════════════════════════════════════ */
export default function App() {
  const [page, setPage] = useState<Page>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [trendData] = useState<DayStats[]>(generateWeeklyTrend);
  const [heatmapData] = useState<HeatmapCell[]>(generateHeatmap);
  const [timeline, setTimeline] = useState<FocusEvent[]>(generateTimeline);
  const [milestones, setMilestones] = useState<Milestone[]>(defaultMilestones);
  const [currentWindow, setCurrentWindow] = useState<{ title: string; process: string } | null>(null);
  const [aiReason, setAiReason] = useState('');
  const [aiProvider, setAiProvider] = useState('');
  const [aiCategory, setAiCategory] = useState<'productive' | 'neutral' | 'distraction'>('neutral');
  const [sessionDistractions, setSessionDistractions] = useState(0);
  const [burnoutAlert, setBurnoutAlert] = useState('');
  const timelineIdRef = useRef(0);

  // Session state
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [focusScore, setFocusScore] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [sessionDuration, setSessionDuration] = useState(45);

  // Listen for real AI focus updates from Electron backend
  useEffect(() => {
    if (!isElectron) return;
    const unsub1 = window.electronAPI!.onFocusUpdate((data) => {
      setFocusScore(data.avgScore || data.focusScore || 0);
      setElapsed(data.sessionElapsed || 0);
      setCurrentWindow(data.currentWindow || null);
      setAiReason(data.reason || '');
      setAiProvider(data.provider || '');
      setAiCategory(data.category || 'neutral');
      setSessionDistractions(data.distractions || 0);
      // Add to timeline
      const id = `live-${++timelineIdRef.current}`;
      const evt: FocusEvent = {
        id,
        timestamp: Date.now(),
        type: data.category === 'distraction' ? 'distraction' : 'milestone',
        message: `${data.currentWindow?.process || 'App'}: ${data.reason} (Score: ${data.focusScore})`,
        score: data.focusScore,
      };
      setTimeline(prev => [evt, ...prev].slice(0, 50));
    });
    const unsub2 = window.electronAPI!.onBurnoutWarning((data) => {
      setBurnoutAlert(data.message);
      const id = `burn-${++timelineIdRef.current}`;
      setTimeline(prev => [{ id, timestamp: Date.now(), type: 'burnout_warning', message: data.message }, ...prev].slice(0, 50));
      setTimeout(() => setBurnoutAlert(''), 10000);
    });
    return () => { unsub1(); unsub2(); };
  }, []);

  // Timer for browser-only mode (simulation)
  useEffect(() => {
    if (isElectron || !isRunning || isPaused) return;
    const interval = setInterval(() => {
      setElapsed(e => e + 1);
      setFocusScore(s => {
        const next = Math.min(100, s + 0.3 + Math.random() * 0.5);
        return Math.round(next * 10) / 10;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isRunning, isPaused]);

  // Elapsed timer (Electron mode — just count seconds)
  useEffect(() => {
    if (!isElectron || !isRunning || isPaused) return;
    const interval = setInterval(() => setElapsed(e => e + 1), 1000);
    return () => clearInterval(interval);
  }, [isRunning, isPaused]);

  // Unlock milestones + confetti
  useEffect(() => {
    setMilestones(prev => prev.map(m => {
      if (!m.unlocked && focusScore >= m.threshold) {
        spawnConfetti();
        return { ...m, unlocked: true };
      }
      return m;
    }));
  }, [Math.floor(focusScore)]);

  const handleStart = useCallback(async (goal: string, duration: number, mode: string) => {
    setIsRunning(true); setIsPaused(false);
    setFocusScore(0); setElapsed(0);
    setSessionDuration(duration);
    setAiReason('');
    setMilestones(defaultMilestones.map(m => ({ ...m, unlocked: false })));
    if (isElectron) {
      await window.electronAPI!.startSession(goal, duration, mode);
    }
  }, []);

  const handlePause = useCallback(async () => {
    setIsPaused(p => !p);
    if (isElectron) await window.electronAPI!.pauseSession();
  }, []);

  const handleStop = useCallback(async () => {
    setIsRunning(false); setIsPaused(false);
    if (isElectron) {
      const result = await window.electronAPI!.stopSession();
      if (result?.avgScore) {
        setTimeline(prev => [{ id: `end-${Date.now()}`, timestamp: Date.now(), type: 'session_end' as any, message: `Session ended — Avg focus: ${result.avgScore}%, Distractions: ${result.distractions}` }, ...prev].slice(0, 50));
      }
    }
  }, []);

  const todayStats = trendData[trendData.length - 1] || { focusScore: 0, sessions: 0, totalFocusMinutes: 0 };

  return (
    <>
      <Sidebar page={page} setPage={setPage}/>
      <div className="main-content">

        {page === 'dashboard' && (
          <>
            <div className="page-header">
              <h2>Dashboard</h2>
              <p>Real-time focus tracking with AI-powered analysis</p>
            </div>

            <StatsRow score={todayStats.focusScore} streak={4} sessions={todayStats.sessions} focusMin={todayStats.totalFocusMinutes}/>

            <div className="dashboard-grid" style={{ marginTop: 20 }}>
              <div className="card">
                <p className="card-title">Live Session</p>
                <h3>Focus Flow Meter</h3>
                <FlowMeter score={Math.round(focusScore)} timer={formatTime(elapsed)}/>
                <SatisfactionBar score={Math.round(focusScore)} milestones={milestones}/>
              </div>

              <div className="card">
                <p className="card-title">Session Setup</p>
                <h3>Start a focus sprint</h3>
                <GoalSetter onStart={handleStart} onPause={handlePause} onStop={handleStop} isRunning={isRunning} isPaused={isPaused}/>
                {isRunning && (
                  <div style={{ marginTop: 16, fontSize: 13 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text-secondary)' }}>
                      <span>Session: {formatTime(elapsed)} / {sessionDuration}:00 {isPaused && '⏸ (paused)'}</span>
                      {aiProvider && <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 99, background: aiProvider === 'rules' ? 'rgba(52,211,153,0.15)' : 'rgba(124,92,252,0.15)', color: aiProvider === 'rules' ? 'var(--green)' : 'var(--purple)' }}>via {aiProvider}</span>}
                    </div>
                    {currentWindow && (
                      <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>💻 Active Window</div>
                        <div style={{ fontSize: 13, color: 'var(--text-primary)' }}>{currentWindow.process} — {currentWindow.title.slice(0, 80)}</div>
                      </div>
                    )}
                    {aiReason && (
                      <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: aiCategory === 'productive' ? 'rgba(52,211,153,0.08)' : aiCategory === 'distraction' ? 'rgba(248,113,113,0.08)' : 'rgba(251,191,36,0.08)', border: `1px solid ${aiCategory === 'productive' ? 'rgba(52,211,153,0.2)' : aiCategory === 'distraction' ? 'rgba(248,113,113,0.2)' : 'rgba(251,191,36,0.2)'}` }}>
                        <div style={{ fontSize: 12, color: aiCategory === 'productive' ? 'var(--green)' : aiCategory === 'distraction' ? 'var(--red)' : 'var(--amber)' }}>
                          {aiCategory === 'productive' ? '✅' : aiCategory === 'distraction' ? '⚠️' : '🟡'} {aiCategory.toUpperCase()} — Score: {Math.round(focusScore)}
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>🤖 {aiReason}</div>
                      </div>
                    )}
                    {sessionDistractions > 0 && (
                      <div style={{ marginTop: 6, fontSize: 12, color: 'var(--red)' }}>⚠️ {sessionDistractions} distraction(s) detected this session</div>
                    )}
                  </div>
                )}
                {burnoutAlert && (
                  <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 8, background: 'rgba(251,191,36,0.12)', fontSize: 13, color: 'var(--amber)' }}>
                    🔥 {burnoutAlert}
                  </div>
                )}
              </div>

              <div className="card full-width">
                <p className="card-title">Activity Stream</p>
                <h3>Recent focus events</h3>
                <Timeline events={timeline}/>
              </div>
            </div>
          </>
        )}

        {page === 'analytics' && (
          <>
            <div className="page-header">
              <h2>Analytics</h2>
              <p>Understand your focus patterns and optimize your productivity</p>
            </div>
            <div className="dashboard-grid">
              <div className="card full-width">
                <p className="card-title">Momentum Trend</p>
                <h3>7-day focus score</h3>
                <TrendChart data={trendData}/>
              </div>
              <div className="card full-width">
                <p className="card-title">Weekly Heatmap</p>
                <h3>Best energy windows</h3>
                <Heatmap data={heatmapData}/>
              </div>
            </div>
          </>
        )}

        {page === 'settings' && (
          <>
            <div className="page-header">
              <h2>Settings</h2>
              <p>Configure your AI provider, blocking rules, and integrations</p>
            </div>
            <SettingsPage settings={settings} setSettings={setSettings}/>
          </>
        )}
      </div>
    </>
  );
}
