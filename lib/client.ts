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
          ? 'The server ran out of time (5-minute limit). Free models vary in speed, so press retry. Finished steps are kept.'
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
/*  Transcription: split audio into < 4 MB pieces, send each to Whisper */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/*  Transcription: split audio into < 4 MB pieces, send each to Whisper */
/* ------------------------------------------------------------------ */

const MAX_BYTES = 3.6 * 1024 * 1024;
const WAV_SECONDS = 100; // 100 s of 16 kHz mono 16-bit ≈ 3.2 MB

type Piece = { blob: Blob; name: string; offset?: number };
/** Pieces are produced one at a time, so a 3-hour call never sits in memory all at once. */
type Source = { kind: string; count: number; get: (i: number) => Promise<Piece> };
type PieceResult = { duration: number; segments: Omit<Segment, 'speaker'>[] };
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

async function mp4Source(file: File): Promise<Source | null> {
  const { openMp4Audio } = await import('./mp4audio');
  const mp4 = await openMp4Audio(file).catch(() => null);
  if (!mp4 || !mp4.duration) return null;
  return {
    kind: 'mp4',
    count: Math.ceil(mp4.duration / WAV_SECONDS),
    get: async (n) => {
      const from = n * WAV_SECONDS;
      const pcm = await mp4.decodeRange(from, Math.min(from + WAV_SECONDS, mp4.duration), 16000);
      return { blob: toWav(pcm, 16000), name: `part${n}.wav`, offset: from };
    },
  };
}

/** Older path: decode the whole file at once. Only safe for smaller files. */
async function fullDecodeSource(file: File): Promise<Source> {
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
  const per = WAV_SECONDS * audio.sampleRate;
  return {
    kind: 'pcm',
    count: Math.ceil(len / per),
    get: async (n) => ({ blob: toWav(mono.subarray(n * per, (n + 1) * per), audio.sampleRate), name: `part${n}.wav`, offset: n * WAV_SECONDS }),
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

async function transcribePiece(p: Piece, language: string, prompt: string, onWait?: (seconds: number) => void): Promise<PieceResult> {
  let limitWaits = 0;
  let errorRetries = 0;
  for (;;) {
    const fd = new FormData();
    fd.append('file', p.blob, p.name);
    fd.append('language', language);
    if (prompt) fd.append('prompt', prompt);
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
      // Groq's free plan allows ~2 hours of audio per hour. Long calls hit that; we wait it out.
      wait = Math.min(Math.max(data.retryAfter || 30, 5), 3600) + 2;
    } else if ((!res || res.status >= 500) && errorRetries++ < 5) {
      wait = 10 * errorRetries;
    } else {
      const err: any = new Error(data.error || `Transcription failed (${res?.status ?? 'network error'})`);
      err.status = res?.status;
      throw err;
    }
    for (let left = Math.ceil(wait); left > 0; left--) {
      onWait?.(left);
      await sleep(1000);
    }
    onWait?.(0);
  }
}

export async function transcribeFile(
  file: File,
  opts: {
    language: string;
    prompt: string;
    onProgress: (done: number, total: number) => void;
    /** Seconds left while waiting for Groq's free-plan limit to reset (0 = done waiting). */
    onWait?: (seconds: number) => void;
    cache?: TranscribeCache;
  },
): Promise<{ segments: Segment[]; duration: number }> {
  const cache = opts.cache || {};
  const run = async (src: Source) => {
    const segments: Segment[] = [];
    let offset = 0;
    for (let i = 0; i < src.count; i++) {
      opts.onProgress(i, src.count);
      const key = `${src.kind}:${i}`;
      let r = cache[key];
      let base: number;
      if (!r) {
        const p = await src.get(i);
        r = await transcribePiece(p, opts.language, opts.prompt, opts.onWait);
        cache[key] = r;
        base = p.offset ?? offset;
      } else base = src.kind === 'mp3' || src.kind === 'whole' ? offset : i * WAV_SECONDS;
      for (const s of r.segments) segments.push({ ...s, start: s.start + base, end: s.end + base, speaker: '?' });
      offset = base + (r.duration || r.segments[r.segments.length - 1]?.end || 0);
    }
    opts.onProgress(src.count, src.count);
    return { segments, duration: offset };
  };

  if (file.size <= MAX_BYTES) return run({ kind: 'whole', count: 1, get: async () => ({ blob: file, name: file.name || 'audio.mp3' }) });
  if (isMp3(file)) {
    try {
      return await run(mp3Source(file));
    } catch (e: any) {
      if (e.status !== 400) throw e; // a cut piece was rejected → fall back to decoding
    }
  }
  const mp4 = await mp4Source(file);
  if (mp4) return run(mp4);
  const { canDecodeWholeFile } = await import('./mp4audio');
  if (!canDecodeWholeFile(file))
    throw new Error(
      'This recording is too large for your browser to split into pieces. Convert it to MP3 (any free online converter works) and upload that, or try Chrome or Edge.',
    );
  return run(await fullDecodeSource(file));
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
