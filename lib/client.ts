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
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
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

const MAX_BYTES = 3.6 * 1024 * 1024;
const WAV_SECONDS = 100; // 100 s of 16 kHz mono 16-bit ≈ 3.2 MB

type Piece = { blob: Blob; name: string; offset?: number };

function isMp3(f: File) {
  return /mpeg|mp3/.test(f.type) || /\.mp3$/i.test(f.name);
}

function slicePieces(file: File): Piece[] {
  const pieces: Piece[] = [];
  const ext = (file.name.match(/\.[a-z0-9]+$/i)?.[0] || '.mp3').toLowerCase();
  for (let i = 0, n = 0; i < file.size; i += MAX_BYTES, n++)
    pieces.push({ blob: file.slice(i, i + MAX_BYTES, file.type || 'audio/mpeg'), name: `part${n}${ext}` });
  return pieces;
}

async function decodePieces(file: File): Promise<Piece[]> {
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
  const pieces: Piece[] = [];
  for (let i = 0, n = 0; i < len; i += per, n++)
    pieces.push({ blob: toWav(mono.subarray(i, i + per), audio.sampleRate), name: `part${n}.wav`, offset: i / audio.sampleRate });
  return pieces;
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

async function transcribePiece(p: Piece, language: string, prompt: string) {
  for (let attempt = 0; ; attempt++) {
    const fd = new FormData();
    fd.append('file', p.blob, p.name);
    fd.append('language', language);
    if (prompt) fd.append('prompt', prompt);
    const res = await fetch('/api/transcribe', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data as { duration: number; segments: Omit<Segment, 'speaker'>[] };
    const err: any = new Error(data.error || `Transcription failed (${res.status})`);
    err.status = res.status;
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep((data.retryAfter || 10 * (attempt + 1)) * 1000);
      continue;
    }
    throw err;
  }
}

export async function transcribeFile(
  file: File,
  opts: { language: string; prompt: string; onProgress: (done: number, total: number) => void },
): Promise<{ segments: Segment[]; duration: number }> {
  const run = async (pieces: Piece[]) => {
    const segments: Segment[] = [];
    let offset = 0;
    for (let i = 0; i < pieces.length; i++) {
      opts.onProgress(i, pieces.length);
      const p = pieces[i];
      const base = p.offset ?? offset;
      const r = await transcribePiece(p, opts.language, opts.prompt);
      for (const s of r.segments) segments.push({ ...s, start: s.start + base, end: s.end + base, speaker: '?' });
      offset = base + (r.duration || r.segments[r.segments.length - 1]?.end || 0);
    }
    opts.onProgress(pieces.length, pieces.length);
    return { segments, duration: offset };
  };

  if (file.size <= MAX_BYTES) return run([{ blob: file, name: file.name || 'audio.mp3' }]);
  if (isMp3(file)) {
    try {
      return await run(slicePieces(file));
    } catch (e: any) {
      if (e.status !== 400) throw e; // a cut piece was rejected → fall back to decoding
    }
  }
  return run(await decodePieces(file));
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
