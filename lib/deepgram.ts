// Speech-to-text with speaker recognition by voice: Deepgram Nova-3 through OpenRouter.
// The audio is already in Vercel Blob under a public URL, so Deepgram downloads it itself:
// one request, no splitting in the browser, no hourly audio limit.

import type { Segment } from './types';

export const STT_MODEL = 'deepgram/nova-3';

type VoiceSegment = Omit<Segment, 'speaker'> & { voice?: number };

export class SttUnavailable extends Error {}

const num = (x: any) => (x === null || x === undefined || x === '' ? NaN : Number(x));
const hasVoice = (x: any) => Number.isFinite(num(x?.speaker));

/** Turn OpenRouter's verbose_json transcription into transcript lines, one per speaker turn. */
export function toSegments(data: any): { segments: VoiceSegment[]; duration: number; diarized: boolean } | null {
  const words: any[] = (Array.isArray(data?.words) ? data.words : []).filter((w: any) => Number.isFinite(num(w?.start)));
  const segs: any[] = (Array.isArray(data?.segments) ? data.segments : []).filter((s: any) => Number.isFinite(num(s?.start)) && String(s?.text || '').trim());
  let out: VoiceSegment[] = [];

  if (words.length && words.some(hasVoice)) {
    // Group words into turns: new line when the speaker changes, after a long pause,
    // or at the end of a sentence once a line is long.
    let cur: { start: number; end: number; voice?: number; words: string[] } | null = null;
    const flush = () => {
      if (cur && cur.words.length) out.push({ start: cur.start, end: cur.end, text: cur.words.join(' '), voice: cur.voice });
      cur = null;
    };
    for (const w of words) {
      const voice = hasVoice(w) ? num(w.speaker) : cur?.voice;
      const text = String(w.punctuated_word ?? w.word ?? '').trim();
      if (!text) continue;
      const start = num(w.start);
      const end = Number.isFinite(num(w.end)) ? num(w.end) : start;
      if (cur && (voice !== cur.voice || start - cur.end > 2 || (cur.words.length >= 60 && /[.?!…]$/.test(cur.words[cur.words.length - 1])))) flush();
      if (!cur) cur = { start, end, voice, words: [] };
      cur.words.push(text);
      cur.end = end;
    }
    flush();
  } else if (segs.length) {
    out = segs.map((s) => ({
      start: num(s.start),
      end: Number.isFinite(num(s.end)) ? num(s.end) : num(s.start),
      text: String(s.text).trim(),
      voice: hasVoice(s) ? num(s.speaker) : undefined,
    }));
  } else return null; // plain text without timings is no use for a call report

  // Merge consecutive short lines of the same voice into one turn.
  const merged: VoiceSegment[] = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && s.voice !== undefined && last.voice === s.voice && s.start - last.end < 1.5 && (last.text + ' ' + s.text).split(/\s+/).length <= 80) {
      last.text += ' ' + s.text;
      last.end = s.end;
    } else merged.push({ ...s });
  }
  if (!merged.length) return null;
  const diarized = new Set(merged.map((s) => s.voice).filter((v) => v !== undefined)).size >= 2;
  const duration = num(data?.duration) || num(data?.usage?.seconds) || merged[merged.length - 1].end;
  return { segments: merged, duration, diarized };
}

/**
 * Transcribe the audio at `url`. Tries the request shapes OpenRouter documents, with speaker
 * recognition first. Rejected requests (400/415/422) are not billed, so trying the next shape is free.
 * Throws SttUnavailable when this route can't be used, so the caller can fall back to Whisper.
 */
export async function transcribeUrl(url: string, language: string, deadline: number) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new SttUnavailable('OPENROUTER_API_KEY is not set');
  const base = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
  const lang = language && language !== 'auto' ? language : undefined;

  const attempts: { form: boolean; diarize: boolean }[] = [
    { form: false, diarize: true },
    { form: true, diarize: true },
    { form: false, diarize: false },
    { form: true, diarize: false },
  ];
  let lastErr = '';
  for (const a of attempts) {
    const left = deadline - Date.now();
    if (left < 20_000) break;
    let body: BodyInit;
    const headers: Record<string, string> = { Authorization: `Bearer ${key}`, 'X-Title': 'Debrief' };
    if (a.form) {
      const fd = new FormData();
      fd.append('model', STT_MODEL);
      fd.append('source_url', url);
      fd.append('response_format', 'verbose_json');
      if (a.diarize) fd.append('diarize', 'true');
      if (lang) fd.append('language', lang);
      body = fd;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({
        model: STT_MODEL,
        input_audio: { url },
        response_format: 'verbose_json',
        ...(a.diarize ? { diarize: true } : {}),
        ...(lang ? { language: lang } : {}),
      });
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), left - 10_000);
    let res: Response;
    try {
      res = await fetch(`${base}/audio/transcriptions`, { method: 'POST', headers, body, signal: ctrl.signal });
    } catch (e: any) {
      clearTimeout(timer);
      throw new SttUnavailable(ctrl.signal.aborted ? 'Transcription took too long' : `Could not reach OpenRouter (${e?.message || e})`);
    }
    clearTimeout(timer);
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const parsed = toSegments(data);
      if (!parsed) throw new SttUnavailable('The transcription came back without timings');
      return { ...parsed, cost: Number(data?.usage?.cost) || 0 };
    }
    lastErr = `${res.status}: ${data?.error?.message || 'error'}`;
    if (res.status === 402) throw new SttUnavailable('OpenRouter credit has run out');
    if (![400, 404, 415, 422].includes(res.status)) break; // 5xx / 429 / timeout: give up on this route
  }
  throw new SttUnavailable(lastErr || 'Not enough time left');
}
