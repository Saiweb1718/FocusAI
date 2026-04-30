// AI Router — Smart hybrid: rules first (instant), LLM fallback (15s)
import { classifyWithRules } from './classifier';
import { analyzeWithOllama, checkOllamaAvailable } from './ollama';
import { analyzeWithOpenAI, analyzeWithClaude, analyzeWithGemini } from './cloudLLM';

export interface FocusResult {
  focusScore: number;
  category: 'productive' | 'neutral' | 'distraction';
  reason: string;
  confidence: number;
  provider: string;
}

export interface ProviderConfig {
  id: 'ollama' | 'openai' | 'claude' | 'gemini';
  apiKey?: string;
  model?: string;
}

export async function analyzeFocus(
  provider: ProviderConfig,
  goal: string,
  windowTitle: string,
  processName: string,
): Promise<FocusResult> {
  // ─── Step 1: Try rule-based classification first (instant, 0ms) ───
  const ruleResult = classifyWithRules(goal, windowTitle, processName);
  if (ruleResult && ruleResult.confidence >= 80) {
    console.log('[AI Router] Rule match (confidence:', ruleResult.confidence, '):', ruleResult.reason);
    return { ...ruleResult, provider: 'rules' };
  }

  // ─── Step 2: Fall through to LLM for ambiguous cases ───
  try {
    switch (provider.id) {
      case 'ollama': {
        const available = await checkOllamaAvailable();
        if (!available) {
          // If Ollama is down and we have a low-confidence rule match, use it
          if (ruleResult) return { ...ruleResult, provider: 'rules (ollama offline)' };
          return { focusScore: 50, category: 'neutral', reason: 'Ollama not running. Start with `ollama serve`.', confidence: 0, provider: 'ollama' };
        }
        const r = await analyzeWithOllama(goal, windowTitle, processName, provider.model || 'llama3.2:1b');
        return { ...r, provider: 'ollama' };
      }
      case 'openai': {
        if (!provider.apiKey) return ruleResult ? { ...ruleResult, provider: 'rules' } : { focusScore: 50, category: 'neutral', reason: 'No OpenAI API key', confidence: 0, provider: 'openai' };
        const r = await analyzeWithOpenAI(provider.apiKey, goal, windowTitle, processName);
        return { ...r, provider: 'openai' };
      }
      case 'claude': {
        if (!provider.apiKey) return ruleResult ? { ...ruleResult, provider: 'rules' } : { focusScore: 50, category: 'neutral', reason: 'No Claude API key', confidence: 0, provider: 'claude' };
        const r = await analyzeWithClaude(provider.apiKey, goal, windowTitle, processName);
        return { ...r, provider: 'claude' };
      }
      case 'gemini': {
        if (!provider.apiKey) return ruleResult ? { ...ruleResult, provider: 'rules' } : { focusScore: 50, category: 'neutral', reason: 'No Gemini API key', confidence: 0, provider: 'gemini' };
        const r = await analyzeWithGemini(provider.apiKey, goal, windowTitle, processName);
        return { ...r, provider: 'gemini' };
      }
      default:
        return ruleResult ? { ...ruleResult, provider: 'rules' } : { focusScore: 50, category: 'neutral', reason: 'Unknown provider', confidence: 0, provider: 'unknown' };
    }
  } catch (err) {
    // On LLM error, fall back to rule result if available
    if (ruleResult) return { ...ruleResult, provider: 'rules (llm error)' };
    return { focusScore: 50, category: 'neutral', reason: `Error: ${err}`, confidence: 0, provider: provider.id };
  }
}
