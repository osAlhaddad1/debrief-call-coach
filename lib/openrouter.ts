// OpenRouter client. The app uses exactly one model: Claude Sonnet 5.5.
// No other model is ever called, and there is no fallback to a different model
// (OpenRouter may still route the same model through Anthropic, Google Vertex or Amazon Bedrock).

export const MODEL = 'anthropic/claude-sonnet-5.5';
export const MODEL_NAME = 'Claude Sonnet 5.5';

export interface ModelPricing {
  /** USD per token. */
  promptPrice: number;
  completionPrice: number;
  context: number;
}

let priceCache: { at: number; pricing: ModelPricing | null } | null = null;

/** Live price of the model from OpenRouter (cached for an hour). */
export async function modelPricing(): Promise<ModelPricing | null> {
  if (priceCache && Date.now() - priceCache.at < 3_600_000) return priceCache.pricing;
  const res = await fetch('https://openrouter.ai/api/v1/models', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Could not load the model price from OpenRouter (${res.status})`);
  const m = ((await res.json()).data || []).find((x: any) => x.id === MODEL);
  const pricing = m
    ? { promptPrice: Number(m.pricing?.prompt) || 0, completionPrice: Number(m.pricing?.completion) || 0, context: m.context_length || 0 }
    : null;
  priceCache = { at: Date.now(), pricing };
  return pricing;
}

/** Rough cost of analysing a call of `minutes` length: transcript + books/instructions in, ~10k tokens out. */
export function estimateCost(p: Pick<ModelPricing, 'promptPrice' | 'completionPrice'>, minutes = 60) {
  return (minutes * 330 + 14000) * p.promptPrice + 10000 * p.completionPrice;
}

export async function chat(opts: {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  models: string[];
  maxTokens?: number;
  temperature?: number;
}): Promise<{ content: string; model: string; cost: number }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set.');

  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-Title': 'Debrief',
      },
      body: JSON.stringify({
        models: opts.models,
        messages: opts.messages,
        temperature: opts.temperature ?? 0.2,
        max_tokens: opts.maxTokens ?? 8000,
        usage: { include: true },
      }),
    });
    const data = await res.json().catch(() => ({}));
    const content = data?.choices?.[0]?.message?.content;
    if (res.ok && content) return { content, model: data.model || opts.models[0], cost: Number(data.usage?.cost) || 0 };

    lastErr = data?.error?.message || `OpenRouter error ${res.status}`;
    if (res.status === 401) throw new Error('OpenRouter rejected the API key (401). Check OPENROUTER_API_KEY.');
    if (res.status === 402)
      throw new Error('Your OpenRouter credit has run out. Add credit at openrouter.ai/settings/credits, then press retry.');
    if (res.status === 429 || res.status >= 500 || !content) {
      await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
      continue;
    }
    break;
  }
  throw new Error(
    `${lastErr}. Claude is sometimes briefly overloaded. Wait a minute and press retry.`,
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
