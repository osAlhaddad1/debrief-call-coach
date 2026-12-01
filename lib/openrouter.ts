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

export type ChatContent = string | { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }[];
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: ChatContent };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * One call to Claude, streamed.
 *
 * Cost safety rules:
 * - Only retries when the request was rejected before any work was done (429 / 5xx at the start,
 *   or a network error before a response). A request that produced output is never re-sent
 *   automatically, because it has already been billed.
 * - Thinking effort is set explicitly. Claude Sonnet 5.5 thinks at "high" effort by default, and
 *   thinking counts against max_tokens: on long calls that used up the whole budget.
 * - Stops itself before `deadline` (ms timestamp) so the server never gets killed mid-answer.
 */
export async function chat(opts: {
  messages: ChatMessage[];
  models: string[];
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  deadline?: number;
}): Promise<{ content: string; model: string; cost: number; finish: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not set.');
  const deadline = opts.deadline ?? Date.now() + 270_000;

  let lastErr = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const left = deadline - Date.now();
    if (left < 30_000) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), left);
    let res: Response;
    try {
      res = await fetch(`${process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1'}/chat/completions`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Debrief' },
        body: JSON.stringify({
          models: opts.models,
          messages: opts.messages,
          max_tokens: opts.maxTokens ?? 8000,
          reasoning: { effort: opts.effort ?? 'low' },
          usage: { include: true },
          stream: true,
        }),
      });
    } catch (e: any) {
      clearTimeout(timer);
      if (ctrl.signal.aborted) break;
      lastErr = `Could not reach OpenRouter (${e?.message || e})`;
      await sleep(3000 * (attempt + 1));
      continue; // nothing was generated, so nothing was billed
    }

    if (!res.ok) {
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      lastErr = data?.error?.message || `OpenRouter error ${res.status}`;
      if (res.status === 401) throw new Error('OpenRouter rejected the API key (401). Check OPENROUTER_API_KEY.');
      if (res.status === 402)
        throw new Error('Your OpenRouter credit has run out. Add credit at openrouter.ai/settings/credits, then press retry.');
      if (res.status === 429 || res.status >= 500) {
        await sleep(4000 * (attempt + 1));
        continue; // rejected up front: not billed
      }
      break;
    }

    // Read the stream. From here on the request is billed, so it is never retried automatically.
    let content = '';
    let model = opts.models[0];
    let cost = 0;
    let finish = '';
    let streamErr = '';
    try {
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue; // ": OPENROUTER PROCESSING" keep-alives
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          let ev: any;
          try {
            ev = JSON.parse(payload);
          } catch {
            continue;
          }
          if (ev.error) streamErr = ev.error.message || 'The AI stopped with an error';
          if (ev.model) model = ev.model;
          const ch = ev.choices?.[0];
          if (ch?.delta?.content) content += ch.delta.content;
          if (ch?.finish_reason) finish = ch.finish_reason;
          if (ev.usage?.cost != null) cost = Number(ev.usage.cost) || 0;
        }
      }
    } catch (e: any) {
      clearTimeout(timer);
      if (ctrl.signal.aborted)
        throw new Error('The AI took too long and was stopped before the server time limit. Nothing was saved; press retry (the transcript is cached for 5 minutes, so a quick retry is cheaper).');
      throw new Error(`The connection to the AI broke off (${e?.message || e}). Press retry.`);
    }
    clearTimeout(timer);
    if (streamErr && !content) throw new Error(`${streamErr}. Press retry.`);
    if (!content) throw new Error('The AI returned an empty answer. Press retry.');
    return { content, model, cost, finish };
  }
  throw new Error(`${lastErr || 'The AI did not respond in time'}. Claude is sometimes briefly overloaded. Wait a minute and press retry.`);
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
