'use client';
import type { Segment } from './types';

export async function api<T = any>(url: string, opts: { method?: string; body?: any } = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && !url.includes('/api/login')) {
    window.location.href = '/login?next=' + encodeURIComponent(window.location.pathname);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(
      data.error ||
        (res.status === 504
          ? 'The server ran out of time (5-minute limit). Press retry. Finished steps are kept.'
          : `Request failed (${res.status})`),
    );
  return data as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ */
/*  Audio upload (cloud via Vercel Blob, or local dev)                 */
/* ------------------------------------------------------------------ */

export async function uploadAudio(file: File, id: string, useBlob: boolean, onProgress: (pct: number) => void) {
  if (useBlob) {
    const { upload } = await import('@vercel/blob/client');
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const blob = await upload(`calls/${id}-${safe}`, file, {
      access: 'public',
      handleUploadUrl: '/api/audio/upload',
      multipart: file.size > 20 * 1024 * 1024,
      onUploadProgress: (e) => onProgress(Math.round(e.percentage)),
    });
    return blob.url;
  }
  const fd = new FormData();
  fd.append('file', file);
  fd.append('id', id);
  onProgress(10);
  const res = await fetch('/api/audio/local', { method: 'POST', body: fd });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Upload failed');
  onProgress(100);
  return data.url as string;
}

/* ------------------------------------------------------------------ */
/*  Transcription: split audio into < 4 MB pieces and send each one    */
/*  Deepgram Nova-3 (speakers by voice) first, Groq Whisper as backup   */
/* ------------------------------------------------------------------ */

const MAX_BYTES = 3.6 * 1024 * 1024;
const WAV_SECONDS = 100; // 100 s of 16 kHz mono 16-bit ≈ 3.2 MB
/** Deepgram pieces overlap by this much, so voices can be matched from one piece to the next. */
const OVERLAP = 8;

/** offset = where the piece's audio starts in the call; core = where its "own" part starts (after the overlap). */
type Piece = { blob: Blob; name: string; offset?: number; core?: number };
/** Pieces are produced one at a time, so a 3-hour call never sits in memory all at once. */
type Source = { kind: string; count: number; get: (i: number) => Promise<Piece> };
type Word = { start: number; end: number; word: string; speaker?: number };
type PieceResult = { duration: number; segments?: Omit<Segment, 'speaker'>[]; words?: Word[]; offset?: number; core?: number; language?: string };

const LANG_CODES: Record<string, string> = {
  french: 'fr', english: 'en', dutch: 'nl', flemish: 'nl', german: 'de', spanish: 'es', italian: 'it', portuguese: 'pt', arabic: 'ar', turkish: 'tr',
  polish: 'pl', russian: 'ru', japanese: 'ja', chinese: 'zh', hindi: 'hi', swedish: 'sv', danish: 'da', norwegian: 'no', ukrainian: 'uk',
};
/** Whisper reports the language as a name ("french") or a code ("fr"); Deepgram needs the code. */
const toLangCode = (l?: string) => {
  const v = String(l || '').trim().toLowerCase();
  return /^[a-z]{2}$/.test(v) ? v : LANG_CODES[v] || '';
};
/** Finished pieces, kept by the caller so a retry continues where it stopped. */
export type TranscribeCache = Record<string, PieceResult>;

function isMp3(f: File) {
  return /mpeg|mp3/.test(f.type) || /\.mp3$/i.test(f.name);
}

function mp3Source(file: File): Source {
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.mp3').toLowerCase();
  return {
    kind: 'mp3',
    count: Math.ceil(file.size / MAX_BYTES),
    get: async (n) => ({ blob: file.slice(n * MAX_BYTES, (n + 1) * MAX_BYTES, file.type || 'audio/mpeg'), name: `part${n}${ext}` }),
  };
}

async function mp4Source(file: File, overlap = 0): Promise<Source | null> {
  const { openMp4Audio } = await import('./mp4audio');
  const mp4 = await openMp4Audio(file).catch(() => null);
  if (!mp4 || !mp4.duration) return null;
  return {
    kind: overlap ? 'mp4o' : 'mp4',
    count: Math.ceil(mp4.duration / WAV_SECONDS),
    get: async (n) => {
      const core = n * WAV_SECONDS;
      const from = Math.max(0, core - overlap);
      const pcm = await mp4.decodeRange(from, Math.min(core + WAV_SECONDS, mp4.duration), 16000);
      return { blob: toWav(pcm, 16000), name: `part${n}.wav`, offset: from, core };
    },
  };
}

/** Older path: decode the whole file at once. Only safe for smaller files. */
async function fullDecodeSource(file: File, overlap = 0): Promise<Source> {
  const Ctx: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
  const ctx = new Ctx({ sampleRate: 16000 });
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  ctx.close();
  const len = audio.length;
  const mono = new Float32Array(len);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const d = audio.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += d[i] / audio.numberOfChannels;
  }
  const rate = audio.sampleRate;
  const per = WAV_SECONDS * rate;
  return {
    kind: overlap ? 'pcmo' : 'pcm',
    count: Math.ceil(len / per),
    get: async (n) => {
      const core = n * WAV_SECONDS;
      const from = Math.max(0, core - overlap);
      return { blob: toWav(mono.subarray(from * rate, (n + 1) * per), rate), name: `part${n}.wav`, offset: from, core };
    },
  };
}

function toWav(samples: Float32Array, rate: number) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

async function transcribePiece(
  p: Piece,
  opts: { language: string; prompt: string; engine: 'deepgram' | 'whisper'; onWait?: (seconds: number) => void },
): Promise<PieceResult> {
  let limitWaits = 0;
  let errorRetries = 0;
  for (;;) {
    const fd = new FormData();
    fd.append('file', p.blob, p.name);
    fd.append('language', opts.language);
    fd.append('engine', opts.engine);
    if (opts.prompt && opts.engine === 'whisper') fd.append('prompt', opts.prompt);
    let res: Response | null = null;
    let data: any = {};
    try {
      res = await fetch('/api/transcribe', { method: 'POST', body: fd });
      data = await res.json().catch(() => ({}));
    } catch {
      /* network hiccup: retried below */
    }
    if (res?.ok) return data as PieceResult;
    if (res?.status === 401) window.location.href = '/login?next=' + encodeURIComponent(window.location.pathname);

    let wait = 0;
    if (res?.status === 429 && limitWaits++ < 30) {
      // Rate limited (Groq's free plan allows ~2 hours of audio per hour). Wait it out.
      wait = Math.min(Math.max(data.retryAfter || 30, 5), 3600) + 2;
    } else if ((!res || (res.status >= 500 && res.status !== 501)) && errorRetries++ < 6) {
      wait = 10 * errorRetries; // upstream failures aren't billed, so retrying is free
    } else {
      const err: any = new Error(data.error || `Transcription failed (${res?.status ?? 'network error'})`);
      err.status = res?.status;
      throw err;
    }
    for (let left = Math.ceil(wait); left > 0; left--) {
      opts.onWait?.(left);
      await sleep(1000);
    }
    opts.onWait?.(0);
  }
}

const normWord = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Join the pieces' words into one call. Deepgram numbers voices separately in every piece,
 * so the overlap between two pieces is used to find which voice is which: words heard in both
 * pieces at the same moment were said by the same person. Voices that can't be matched get a
 * new number; the AI later decides for every voice whether it is "you" or "them".
 */
export function stitchWords(results: PieceResult[]): { words: (Word & { voice?: number })[]; duration: number } {
  const out: (Word & { voice?: number })[] = [];
  let nextVoice = 0;
  let cum = 0;
  results.forEach((r, i) => {
    const base = r.offset ?? cum;
    const core = r.core ?? base;
    const words = (r.words || []).map((w) => ({ ...w, start: w.start + base, end: w.end + base }));
    const map = new Map<number, number>();
    if (i > 0) {
      const votes = new Map<string, number>();
      for (const w of words) {
        if (w.start >= core || w.speaker === undefined) continue;
        // The earlier piece's word said at the same moment (same word preferred).
        let best: (typeof out)[number] | null = null;
        for (let j = out.length - 1; j >= 0 && out[j].start > w.start - 1.5; j--) {
          const o = out[j];
          if (o.voice === undefined || Math.abs(o.start - w.start) > 0.5) continue;
          const same = normWord(o.word) === normWord(w.word);
          if (!best || (same && normWord(best.word) !== normWord(w.word)) || (same === (normWord(best.word) === normWord(w.word)) && Math.abs(o.start - w.start) < Math.abs(best.start - w.start))) best = o;
        }
        if (best) votes.set(`${w.speaker}|${best.voice}`, (votes.get(`${w.speaker}|${best.voice}`) || 0) + 1);
      }
      const used = new Set<number>();
      [...votes.entries()]
        .sort((a, b) => b[1] - a[1])
        .forEach(([key]) => {
          const [local, global] = key.split('|').map(Number);
          if (!map.has(local) && !used.has(global)) {
            map.set(local, global);
            used.add(global);
          }
        });
    }
    for (const w of words) {
      if (i > 0 && w.start < core - 0.05) continue; // already in the previous piece
      let voice: number | undefined;
      if (w.speaker !== undefined) {
        if (!map.has(w.speaker)) map.set(w.speaker, nextVoice++);
        voice = map.get(w.speaker);
      }
      out.push({ ...w, voice });
    }
    cum = base + (r.duration || (words.length ? words[words.length - 1].end - base : 0));
  });
  return { words: out, duration: cum };
}

/** Group words into transcript lines: a new line when the voice changes, after a pause, or after a long sentence. */
export function wordsToSegments(words: (Word & { voice?: number })[]): Segment[] {
  const out: Segment[] = [];
  let cur: { start: number; end: number; voice?: number; words: string[]; count: number } | null = null;
  const flush = () => {
    if (cur && cur.words.length)
      out.push({ start: cur.start, end: cur.end, text: cur.words.join(' '), speaker: '?', ...(cur.voice !== undefined ? { voice: cur.voice } : {}) });
    cur = null;
  };
  for (const w of words) {
    const voice = w.voice ?? cur?.voice;
    // Without voices, one sentence per line, so speakers can be worked out line by line.
    const maxWords = voice === undefined ? 1 : 60;
    if (cur && (voice !== cur.voice || w.start - cur.end > 2 || (cur.count >= maxWords && /[.?!…]["»”]?$/.test(cur.words[cur.words.length - 1])))) flush();
    if (!cur) cur = { start: w.start, end: w.end, voice, words: [], count: 0 };
    cur.words.push(w.word);
    cur.count += w.word.split(/\s+/).length;
    cur.end = w.end;
  }
  flush();
  return out;
}

export async function transcribeFile(
  file: File,
  opts: {
    language: string;
    prompt: string;
    onProgress: (done: number, total: number) => void;
    /** Seconds left while waiting for a rate limit to reset (0 = done waiting). */
    onWait?: (seconds: number) => void;
    /** Called once if the voice-recognising engine can't be used and Whisper takes over. */
    onFallback?: (reason: string) => void;
    cache?: TranscribeCache;
  },
): Promise<{ segments: Segment[]; duration: number }> {
  const cache = opts.cache || {};

  // Deepgram: pieces in parallel (3 at a time), then stitched together with voices matched.
  const runDeepgram = async (src: Source) => {
    const results: PieceResult[] = new Array(src.count);
    let next = 0;
    let done = 0;
    let failed: any = null;
    opts.onProgress(0, src.count);

    // Deepgram needs to be told the language (without it, it assumes English and hears almost
    // nothing in a French call). On "Detect automatically", let Whisper (free) listen to one piece.
    let language = opts.language;
    if (!language || language === 'auto') {
      const key = `lang:${src.kind}`;
      if (!cache[key]) {
        try {
          const p = await src.get(Math.floor(src.count / 3));
          const r = await transcribePiece(p, { ...opts, engine: 'whisper' });
          cache[key] = { duration: 0, language: toLangCode(r.language) };
        } catch {
          cache[key] = { duration: 0, language: '' };
        }
      }
      language = cache[key].language || 'auto';
    }

    const worker = async () => {
      while (!failed && next < src.count) {
        const i = next++;
        const key = `dg:${src.kind}:${i}`;
        if (!cache[key]) {
          const p = await src.get(i);
          const r = await transcribePiece(p, { ...opts, language, engine: 'deepgram' });
          cache[key] = { ...r, offset: p.offset, core: p.core };
        }
        results[i] = cache[key];
        opts.onProgress(++done, src.count);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(3, src.count) }, () =>
        worker().catch((e) => {
          failed = failed || e;
        }),
      ),
    );
    if (failed) throw failed;
    const { words, duration } = stitchWords(results);

    // Sanity check: real conversation is well over 60 words a minute. Far fewer means Deepgram
    // didn't understand the audio, so use Whisper rather than save an almost empty transcript.
    const wordCount = words.reduce((n, w) => n + w.word.split(/\s+/).length, 0);
    if (duration > 60 && wordCount < (duration / 60) * 20) {
      const err: any = new Error(`Deepgram returned only ${wordCount} words for ${Math.round(duration / 60)} minutes of audio`);
      err.thin = true;
      throw err;
    }
    return { segments: wordsToSegments(words), duration };
  };

  // Whisper: one piece at a time (Groq's free plan is rate-limited anyway).
  const runWhisper = async (src: Source) => {
    const segments: Segment[] = [];
    let offset = 0;
    for (let i = 0; i < src.count; i++) {
      opts.onProgress(i, src.count);
      const key = `${src.kind}:${i}`;
      let r = cache[key];
      let base: number;
      if (!r) {
        const p = await src.get(i);
        r = await transcribePiece(p, { ...opts, engine: 'whisper' });
        cache[key] = r;
        base = p.offset ?? offset;
      } else base = src.kind === 'mp3' || src.kind === 'whole' ? offset : i * WAV_SECONDS;
      for (const s of r.segments || []) segments.push({ ...s, start: s.start + base, end: s.end + base, speaker: '?' });
      offset = base + (r.duration || r.segments?.[r.segments.length - 1]?.end || 0);
    }
    opts.onProgress(src.count, src.count);
    return { segments, duration: offset };
  };

  const tooBig = () =>
    new Error('This recording is too large for your browser to split into pieces. Convert it to MP3 (any free online converter works) and upload that, or try Chrome or Edge.');
  const whole: Source = { kind: 'whole', count: 1, get: async () => ({ blob: file, name: file.name || 'audio.mp3', offset: 0, core: 0 }) };

  // 1. Deepgram, with speakers recognised by voice.
  try {
    let src: Source | null = file.size <= MAX_BYTES ? whole : await mp4Source(file, OVERLAP);
    if (!src && isMp3(file)) src = mp3Source(file);
    if (!src) {
      const { canDecodeWholeFile } = await import('./mp4audio');
      if (!canDecodeWholeFile(file)) throw tooBig();
      src = await fullDecodeSource(file, OVERLAP);
    }
    return await runDeepgram(src);
  } catch (e: any) {
    const anyDone = Object.keys(cache).some((k) => k.startsWith('dg:'));
    // Switch engines when Deepgram can't be used at all, or understood almost nothing.
    // A failure halfway through is retried instead (finished pieces are kept).
    if (!e?.thin && (anyDone || ![400, 402, 404, 413, 415, 422, 500, 501].includes(e?.status))) throw e;
    opts.onFallback?.(e?.message || 'unavailable');
  }

  // 2. Whisper (free) as the backup.
  if (file.size <= MAX_BYTES) return runWhisper(whole);
  const mp4 = await mp4Source(file);
  if (mp4) return runWhisper(mp4);
  if (isMp3(file)) {
    try {
      return await runWhisper(mp3Source(file));
    } catch (e: any) {
      if (e.status !== 400) throw e; // a cut piece was rejected → fall back to decoding
    }
  }
  const { canDecodeWholeFile } = await import('./mp4audio');
  if (!canDecodeWholeFile(file)) throw tooBig();
  return runWhisper(await fullDecodeSource(file));
}

/** Parse a pasted transcript. Supports "[00:12] Name: text", "Name: text", or plain lines. */
export function parsePastedTranscript(text: string): Segment[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const names: string[] = [];
  const segs: Segment[] = [];
  let t = 0;
  for (const line of lines) {
    let rest = line;
    let time: number | null = null;
    const tm = rest.match(/^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*[-–]?\s*/);
    if (tm) {
      const p = tm[1].split(':').map(Number);
      time = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
      rest = rest.slice(tm[0].length);
    }
    let speaker: Segment['speaker'] = '?';
    const sm = rest.match(/^([A-Za-zÀ-ɏ؀-ۿ .'-]{1,30}):\s+/);
    if (sm) {
      const name = sm[1].trim().toLowerCase();
      if (!names.includes(name)) names.push(name);
      speaker = ['me', 'you', 'ik', 'rep', 'seller', 'sales'].includes(name) ? 'you' : names.indexOf(name) === 0 ? 'you' : 'them';
      rest = rest.slice(sm[0].length);
    }
    const words = rest.split(/\s+/).length;
    const start = time ?? t;
    const end = start + Math.max(2, words / 2.5);
    t = end;
    segs.push({ start, end, text: rest, speaker });
  }
  for (let i = 0; i < segs.length - 1; i++) if (segs[i + 1].start > segs[i].start) segs[i].end = segs[i + 1].start;
  return segs;
}

export function audioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const a = document.createElement('audio');
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      resolve(isFinite(a.duration) ? a.duration : 0);
      URL.revokeObjectURL(a.src);
    };
    a.onerror = () => resolve(0);
    a.src = URL.createObjectURL(file);
  });
}

/** Runs speaker detection, which long calls finish over several requests. */
export async function detectSpeakers(id: string, onProgress?: (done: number, total: number) => void) {
  let from = 0;
  for (;;) {
    const r = await api<{ segments: Segment[]; next: number | null; total: number }>(`/api/recordings/${id}/speakers`, { body: { from } });
    if (r.next == null || r.next <= from) return r.segments;
    from = r.next;
    onProgress?.(from, r.total);
  }
}
