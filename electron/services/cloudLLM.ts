// Cloud LLM Service — BYOK support for OpenAI, Claude, and Gemini

export interface CloudLLMResponse {
  focusScore: number;
  category: 'productive' | 'neutral' | 'distraction';
  reason: string;
  confidence: number;
}

function buildSystemPrompt(): string {
  return `You are a focus analysis AI embedded in a productivity app. When given the user's goal and their current active window, you must respond ONLY with a JSON object:
{"focusScore": <0-100>, "category": "<productive|neutral|distraction>", "reason": "<short explanation>", "confidence": <0-100>}
Do not include markdown formatting, code blocks, or any text outside the JSON.`;
}

function buildUserPrompt(goal: string, windowTitle: string, processName: string): string {
  return `Goal: "${goal}"\nActive app: ${processName}\nWindow title: "${windowTitle}"\n\nIs this focused on the goal?`;
}

function parseResponse(text: string): CloudLLMResponse {
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        focusScore: Math.max(0, Math.min(100, Number(parsed.focusScore) || 50)),
        category: ['productive', 'neutral', 'distraction'].includes(parsed.category) ? parsed.category : 'neutral',
        reason: String(parsed.reason || 'Unable to determine'),
        confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 50)),
      };
    }
  } catch { /* fall through */ }
  return { focusScore: 50, category: 'neutral', reason: 'Could not parse response', confidence: 0 };
}

// ─── OpenAI (ChatGPT) ───
export async function analyzeWithOpenAI(apiKey: string, goal: string, windowTitle: string, processName: string): Promise<CloudLLMResponse> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserPrompt(goal, windowTitle, processName) },
      ],
      temperature: 0.1,
      max_tokens: 150,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  return parseResponse(data.choices?.[0]?.message?.content || '');
}

// ─── Claude (Anthropic) ───
export async function analyzeWithClaude(apiKey: string, goal: string, windowTitle: string, processName: string): Promise<CloudLLMResponse> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-3-haiku-20240307',
      max_tokens: 150,
      system: buildSystemPrompt(),
      messages: [{ role: 'user', content: buildUserPrompt(goal, windowTitle, processName) }],
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  const text = data.content?.[0]?.text || '';
  return parseResponse(text);
}

// ─── Gemini (Google) ───
export async function analyzeWithGemini(apiKey: string, goal: string, windowTitle: string, processName: string): Promise<CloudLLMResponse> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${buildSystemPrompt()}\n\n${buildUserPrompt(goal, windowTitle, processName)}` }] }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 150 },
    }),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseResponse(text);
}
