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

const speakerOf = (x: any): number | undefined => {
  if (Number.isFinite(num(x?.speaker))) return num(x.speaker);
  const m = String(x?.speaker_label ?? x?.speaker ?? '').match(/(\d+)/);
  return m ? Number(m[1]) : undefined;
};

/** Split a block of text into sentences, spreading the block's time over them by length. */
function splitTimed(text: string, start: number, end: number, speaker?: number): SttWord[] {
  const parts = text.match(/[^.!?…]+[.!?…]+["»”]?\s*|[^.!?…]+$/g)?.map((t) => t.trim()).filter(Boolean) || [text];
  const total = parts.reduce((n, t) => n + t.length, 0) || 1;
  let t0 = start;
  return parts.map((t) => {
    const d = ((end - start) * t.length) / total;
    const w = { start: t0, end: t0 + d, word: t, speaker };
    t0 += d;
    return w;
  });
}

/**
 * Words (with per-piece voice numbers) from OpenRouter's verbose_json transcription.
 * Handles words at the top level, words nested in segments, or only segments (then each
 * segment is split into sentences so the transcript never ends up as a few giant blocks).
 */
export function wordsFrom(data: any): SttWord[] {
  const segs: any[] = Array.isArray(data?.segments) ? data.segments : [];
  const raw: any[] = Array.isArray(data?.words) && data.words.length ? data.words : segs.flatMap((s) => (Array.isArray(s?.words) ? s.words.map((w: any) => ({ speaker: s.speaker, speaker_label: s.speaker_label, ...w })) : []));
  const words = raw
    .map((w: any) => ({
      start: num(w?.start),
      end: Number.isFinite(num(w?.end)) ? num(w.end) : num(w?.start),
      word: String(w?.punctuated_word ?? w?.word ?? w?.text ?? '').trim(),
      speaker: speakerOf(w),
    }))
    .filter((w: SttWord) => Number.isFinite(w.start) && w.word);
  if (words.length) {
    // Word lists can come without punctuation or capitals while the segment text has them.
    // When a segment's text has exactly as many tokens as its words, use those tokens.
    for (const s of segs) {
      const tokens = String(s?.text || '').trim().split(/\s+/).filter(Boolean);
      const start = num(s?.start);
      const end = num(s?.end);
      if (!tokens.length || !Number.isFinite(start) || !Number.isFinite(end)) continue;
      const inSeg = words.filter((w) => w.start >= start - 0.02 && w.start <= end + 0.02);
      if (inSeg.length === tokens.length) inSeg.forEach((w, i) => (w.word = tokens[i]));
    }
    return words;
  }

  const fromSegs = segs.flatMap((s) => {
    const text = String(s?.text || '').trim();
    const start = num(s?.start);
    if (!text || !Number.isFinite(start)) return [];
    const end = Number.isFinite(num(s?.end)) ? num(s.end) : start;
    return splitTimed(text, start, end, speakerOf(s));
  });
  if (fromSegs.length) return fromSegs;

  // Only plain text: spread it over the piece's duration.
  const text = String(data?.text || '').trim();
  const dur = num(data?.duration) || num(data?.usage?.seconds) || 0;
  return text ? splitTimed(text, 0, dur || text.length / 15) : [];
}

/** Content-free summary of a response's structure, for the server log. */
export function shapeOf(data: any) {
  const segs = Array.isArray(data?.segments) ? data.segments : [];
  const words = Array.isArray(data?.words) ? data.words : [];
  return {
    keys: Object.keys(data || {}),
    words: words.length,
    wordsWithSpeaker: words.filter((w: any) => speakerOf(w) !== undefined).length,
    wordKeys: Object.keys(words[0] || {}),
    segments: segs.length,
    segmentsWithSpeaker: segs.filter((x: any) => speakerOf(x) !== undefined).length,
    segmentKeys: Object.keys(segs[0] || {}),
    nestedWords: segs.reduce((n: number, x: any) => n + (Array.isArray(x?.words) ? x.words.length : 0), 0),
    textChars: String(data?.text || '').length,
  };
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
      timestamp_granularities: ['word', 'segment'],
      diarize: true,
      ...(language && language !== 'auto' ? { language } : {}),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Transcription failed (${res.status})`;
    throw new SttError(msg, res.status, Number(res.headers.get('retry-after')) || undefined);
  }
  console.log('[stt] response shape', JSON.stringify({ language: language || 'auto', ...shapeOf(data) }));
  const words = wordsFrom(data);
  const duration = num(data?.duration) || num(data?.usage?.seconds) || words[words.length - 1]?.end || 0;
  return { duration, words, cost: Number(data?.usage?.cost) || 0 };
}
