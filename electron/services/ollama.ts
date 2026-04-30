// Ollama Service — Connects to local Ollama REST API (http://localhost:11434)

const OLLAMA_BASE = 'http://localhost:11434';

export interface OllamaResponse {
  focusScore: number;       // 0-100
  category: 'productive' | 'neutral' | 'distraction';
  reason: string;
  confidence: number;
}

function buildPrompt(goal: string, windowTitle: string, processName: string): string {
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

export async function checkOllamaAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function getOllamaModels(): Promise<string[]> {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`);
    const data = await res.json();
    return (data.models || []).map((m: any) => m.name);
  } catch {
    return [];
  }
}

export async function analyzeWithOllama(
  goal: string,
  windowTitle: string,
  processName: string,
  model = 'llama3.2:1b'
): Promise<OllamaResponse> {
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt: buildPrompt(goal, windowTitle, processName),
        stream: false,
        options: { temperature: 0.1, num_predict: 120 },
      }),
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json();
    const text = data.response || '';
    console.log('[Ollama] Raw response:', text.slice(0, 200));

    // Robust JSON extraction — find the first balanced {...}
    const start = text.indexOf('{');
    if (start !== -1) {
      let depth = 0;
      let end = start;
      for (let i = start; i < text.length; i++) {
        if (text[i] === '{') depth++;
        if (text[i] === '}') depth--;
        if (depth === 0) { end = i + 1; break; }
      }
      const jsonStr = text.slice(start, end);
      try {
        const parsed = JSON.parse(jsonStr);
        const cat = String(parsed.category || '').toLowerCase();
        return {
          focusScore: Math.max(0, Math.min(100, Number(parsed.focusScore) || 50)),
          category: (['productive', 'neutral', 'distraction'].includes(cat) ? cat : 'neutral') as OllamaResponse['category'],
          reason: String(parsed.reason || 'Unable to determine').slice(0, 80),
          confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 50)),
        };
      } catch { /* fall through */ }
    }

    return { focusScore: 50, category: 'neutral', reason: 'Could not parse AI response', confidence: 20 };
  } catch (err) {
    return { focusScore: 50, category: 'neutral', reason: `Ollama error: ${String(err).slice(0, 60)}`, confidence: 0 };
  }
}
