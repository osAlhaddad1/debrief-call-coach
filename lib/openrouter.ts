// OpenRouter client restricted to FREE models.

export interface FreeModel {
  id: string;
  name: string;
  context: number;
}

let cache: { at: number; models: FreeModel[] } | null = null;

// Strong general-purpose families get a boost; small/fast variants get pushed down.
const FAMILIES = /deepseek|qwen|gpt-oss|llama|gemini|gemma|kimi|glm|mistral|nemotron|claude|grok/i;
const SMALL = /nano|mini|lightning|flash|lite|tiny|small|\b[0-9](\.\d)?b\b|clip|lyria|audio|image|tts/i;
const ROUTER = 'openrouter/free';

function modelScore(id: string) {
  const sizes = Array.from(id.matchAll(/(\d+(?:\.\d+)?)b(?![a-z])/gi)).map((m) => parseFloat(m[1]));
  let size = sizes.length ? Math.max(...sizes) : /ultra|large|max|pro/i.test(id) ? 200 : /super|medium/i.test(id) ? 100 : 30;
  if (FAMILIES.test(id)) size += 150;
  if (SMALL.test(id)) size -= 1000;
  return size;
}

export async function listFreeModels(): Promise<FreeModel[]> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache.models;
  const res = await fetch('https://openrouter.ai/api/v1/models', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load model list from OpenRouter (${res.status})`);
  const data = await res.json();
  const models: FreeModel[] = (data.data || [])
    .filter((m: any) => {
      const free = String(m.id).endsWith(':free') || m.id === ROUTER;
      const out: string[] | undefined = m.architecture?.output_modalities;
      const textOnly = !out || (out.includes('text') && !out.some((o) => o === 'audio' || o === 'image'));
      return free && textOnly && (m.context_length || 0) >= 16000;
    })
    .map((m: any) => ({ id: m.id, name: m.name || m.id, context: m.context_length || 0 }));

  models.sort((a, b) => (a.id === ROUTER ? 1 : b.id === ROUTER ? -1 : modelScore(b.id) - modelScore(a.id) || b.context - a.context));
  cache = { at: Date.now(), models };
  return models;
}

/**
 * Primary model + fallbacks. OpenRouter tries them in order if one is down or rate-limited.
 * `minContext` (tokens) skips models whose context window can't hold a long transcript.
 */
export async function resolveModels(preferred?: string, minContext = 0): Promise<string[]> {
  const forced = preferred && preferred !== 'auto' ? preferred : process.env.OPENROUTER_MODEL;
  let free: FreeModel[] = [];
  try {
    free = await listFreeModels();
  } catch {
    /* fall through */
  }
  const fits = free.filter((m) => m.context >= minContext);
  const ids = (fits.length ? fits : [...free].sort((a, b) => b.context - a.context)).map((m) => m.id).filter((id) => id !== ROUTER);
  // Up to 2 specific models, then OpenRouter's own free router as the last safety net.
  const unique = Array.from(new Set([forced, ...ids].filter(Boolean) as string[])).slice(0, 2);
  if (free.some((m) => m.id === ROUTER) || !unique.length) unique.push(ROUTER);
  if (!unique.length) throw new Error('No free model available on OpenRouter right now. Pick one in Settings.');
  return unique;
}

export async function chat(opts: {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  models: string[];
  maxTokens?: number;
  temperature?: number;
}): Promise<{ content: string; model: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set.');

  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-Title': 'Call Coach',
      },
      body: JSON.stringify({
        models: opts.models,
        messages: opts.messages,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 8000,
      }),
    });
    const data = await res.json().catch(() => ({}));
    const content = data?.choices?.[0]?.message?.content;
    if (res.ok && content) return { content, model: data.model || opts.models[0] };

    lastErr = data?.error?.message || `OpenRouter error ${res.status}`;
    if (res.status === 401) throw new Error('OpenRouter rejected the API key (401). Check OPENROUTER_API_KEY.');
    if (res.status === 429 || res.status >= 500 || !content) {
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
      continue;
    }
    break;
  }
  throw new Error(
    `${lastErr}. Free models are sometimes busy or rate-limited — wait a minute and retry, or pick another model in Settings.`,
  );
}

/** Extract a JSON object from model output (handles ```json fences, prose, trailing commas). */
export function extractJSON<T = any>(text: string): T | null {
  if (!text) return null;
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1];
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  const raw = t.slice(start, end + 1);
  for (const candidate of [raw, raw.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* try next */
    }
  }
  return null;
}
