// Speech-to-text with speaker recognition by voice: Deepgram Nova-3 through OpenRouter.
// OpenRouter only accepts the audio inline for this model (no URLs), at most 25 MB and about
// a minute of processing per request, so the browser sends the call in short pieces.

export const STT_MODEL = 'deepgram/nova-3';

export interface SttWord {
  start: number;
  end: number;
  word: string;
  /** Voice number within this piece (numbers are NOT consistent across pieces). */
  speaker?: number;
}

const num = (x: any) => (x === null || x === undefined || x === '' ? NaN : Number(x));

/** Words (with per-piece voice numbers) from OpenRouter's verbose_json transcription. */
export function wordsFrom(data: any): SttWord[] {
  const words = (Array.isArray(data?.words) ? data.words : [])
    .map((w: any) => ({
      start: num(w?.start),
      end: Number.isFinite(num(w?.end)) ? num(w.end) : num(w?.start),
      word: String(w?.punctuated_word ?? w?.word ?? '').trim(),
      speaker: Number.isFinite(num(w?.speaker)) ? num(w.speaker) : undefined,
    }))
    .filter((w: SttWord) => Number.isFinite(w.start) && w.word);
  if (words.length) return words;
  // No word list: fall back to segments, one "word" per segment.
  return (Array.isArray(data?.segments) ? data.segments : [])
    .map((s: any) => ({
      start: num(s?.start),
      end: Number.isFinite(num(s?.end)) ? num(s.end) : num(s?.start),
      word: String(s?.text || '').trim(),
      speaker: Number.isFinite(num(s?.speaker)) ? num(s.speaker) : undefined,
    }))
    .filter((w: SttWord) => Number.isFinite(w.start) && w.word);
}

export class SttError extends Error {
  constructor(message: string, public status: number, public retryAfter?: number) {
    super(message);
  }
}

/** Transcribe one piece of audio (sent inline) with speaker recognition. */
export async function transcribePiece(file: Blob, name: string, language: string) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new SttError('OPENROUTER_API_KEY is not set', 500);
  const base = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
  const format = (name.match(/\.([a-z0-9]+)$/i)?.[1] || 'wav').toLowerCase();
  const data64 = Buffer.from(await file.arrayBuffer()).toString('base64');

  const res = await fetch(`${base}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Debrief' },
    body: JSON.stringify({
      model: STT_MODEL,
      input_audio: { data: data64, format: format === 'mp3' || format === 'wav' || format === 'm4a' ? format : 'wav' },
      response_format: 'verbose_json',
      diarize: true,
      ...(language && language !== 'auto' ? { language } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Transcription failed (${res.status})`;
    throw new SttError(msg, res.status, Number(res.headers.get('retry-after')) || undefined);
  }
  const words = wordsFrom(data);
  const duration = num(data?.duration) || num(data?.usage?.seconds) || words[words.length - 1]?.end || 0;
  return { duration, words, cost: Number(data?.usage?.cost) || 0 };
}
