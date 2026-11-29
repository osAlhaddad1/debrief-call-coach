'use client';
/*
 * Streaming decoder for MP4 / M4A / 3GP / MOV audio (AAC).
 *
 * decodeAudioData() needs the whole file in memory and decodes it in one go,
 * which stalls or crashes the tab on long recordings (a 3-hour call is >1 GB of PCM).
 * Here we read the MP4 sample tables, then decode only the slice we need with WebCodecs,
 * so memory stays at a few MB no matter how long the call is.
 */

export interface Mp4Audio {
  duration: number; // seconds
  /** Decode [from, to) seconds into mono PCM at `rate` Hz. */
  decodeRange(from: number, to: number, rate: number): Promise<Float32Array>;
}

const MAX_FILE_FOR_FULL_DECODE = 60 * 1024 * 1024;
export const canDecodeWholeFile = (f: File) => f.size <= MAX_FILE_FOR_FULL_DECODE;

async function read(file: File, pos: number, len: number) {
  return new DataView(await file.slice(pos, pos + len).arrayBuffer());
}
const fourcc = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));

type Box = { type: string; start: number; end: number; body: number }; // offsets inside a DataView

function boxes(v: DataView, from: number, to: number): Box[] {
  const out: Box[] = [];
  let p = from;
  while (p + 8 <= to) {
    let size = v.getUint32(p);
    const type = fourcc(v, p + 4);
    let body = p + 8;
    if (size === 1) {
      size = Number(v.getBigUint64(p + 8));
      body = p + 16;
    } else if (size === 0) size = to - p;
    if (size < 8 || p + size > to) break;
    out.push({ type, start: p, end: p + size, body });
    p += size;
  }
  return out;
}
const child = (v: DataView, b: Box, type: string) => boxes(v, b.body, b.end).find((c) => c.type === type);
function path(v: DataView, b: Box, ...types: string[]) {
  let cur: Box | undefined = b;
  for (const t of types) cur = cur && child(v, cur, t);
  return cur;
}

/** Find the AudioSpecificConfig inside an esds box (walks the MPEG-4 descriptors). */
function audioSpecificConfig(v: DataView, esds: Box): Uint8Array | null {
  let p = esds.body + 4; // version + flags
  const end = esds.end;
  const len = () => {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const b = v.getUint8(p++);
      n = (n << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return n;
  };
  while (p < end) {
    const tag = v.getUint8(p++);
    const n = len();
    if (tag === 0x03) {
      const flags = v.getUint8(p + 2);
      p += 3;
      if (flags & 0x80) p += 2;
      if (flags & 0x40) p += 1 + v.getUint8(p);
      if (flags & 0x20) p += 2;
    } else if (tag === 0x04) p += 13;
    else if (tag === 0x05) return new Uint8Array(v.buffer, v.byteOffset + p, n).slice();
    else p += n;
  }
  return null;
}

export async function openMp4Audio(file: File): Promise<Mp4Audio | null> {
  if (typeof (window as any).AudioDecoder === 'undefined') return null;

  // 1. Find the moov box at the top level (it is often at the very end of phone recordings).
  let pos = 0;
  let moov: DataView | null = null;
  while (pos + 8 <= file.size) {
    const h = await read(file, pos, 16);
    let size = h.getUint32(0);
    const type = fourcc(h, 4);
    if (size === 1) size = Number(h.getBigUint64(8));
    else if (size === 0) size = file.size - pos;
    if (pos === 0 && type !== 'ftyp' && type !== 'moov' && type !== 'mdat' && type !== 'wide' && type !== 'free') return null;
    if (size < 8) return null;
    if (type === 'moov') {
      if (size > 200 * 1024 * 1024) return null;
      moov = await read(file, pos, size);
      break;
    }
    pos += size;
  }
  if (!moov) return null;
  const v = moov;
  const root: Box = { type: 'moov', start: 0, end: v.byteLength, body: 8 };

  // 2. The first sound track.
  const trak = boxes(v, root.body, root.end)
    .filter((b) => b.type === 'trak')
    .find((t) => {
      const hdlr = path(v, t, 'mdia', 'hdlr');
      return hdlr && fourcc(v, hdlr.body + 8) === 'soun';
    });
  if (!trak) return null;
  const mdhd = path(v, trak, 'mdia', 'mdhd')!;
  const ver = v.getUint8(mdhd.body);
  const timescale = v.getUint32(mdhd.body + (ver === 1 ? 20 : 12));
  const stbl = path(v, trak, 'mdia', 'minf', 'stbl');
  if (!stbl || !timescale) return null;

  // 3. Codec config (AAC only — that is what phones and recorders produce).
  const stsd = child(v, stbl, 'stsd')!;
  const entry = boxes(v, stsd.body + 8, stsd.end)[0];
  if (!entry || entry.type !== 'mp4a') return null;
  const channels = v.getUint16(entry.body + 16);
  const entryRate = v.getUint32(entry.body + 24) >>> 16;
  let esds: Box | undefined;
  for (let p = entry.body + 28; p < entry.end - 8 && !esds; p++)
    if (fourcc(v, p + 4) === 'esds') esds = { type: 'esds', start: p, end: p + v.getUint32(p), body: p + 8 };
  if (!esds) return null;
  const asc = audioSpecificConfig(v, esds);
  if (!asc || !asc.length) return null;
  const aot = asc[0] >> 3;
  const codec = `mp4a.40.${aot === 31 ? 2 : aot}`;
  const config = { codec, sampleRate: entryRate || 44100, numberOfChannels: channels || 1, description: asc };
  try {
    const sup = await (window as any).AudioDecoder.isConfigSupported(config);
    if (!sup?.supported) return null;
  } catch {
    return null;
  }

  // 4. Sample tables → byte offset, size and time of every AAC frame.
  const stsz = child(v, stbl, 'stsz')!;
  const fixed = v.getUint32(stsz.body + 4);
  const count = v.getUint32(stsz.body + 8);
  const sizes = new Uint32Array(count);
  for (let i = 0; i < count; i++) sizes[i] = fixed || v.getUint32(stsz.body + 12 + i * 4);

  const stco = child(v, stbl, 'stco');
  const co64 = child(v, stbl, 'co64');
  const chunkOffsets: number[] = [];
  if (stco) for (let i = 0, n = v.getUint32(stco.body + 4); i < n; i++) chunkOffsets.push(v.getUint32(stco.body + 8 + i * 4));
  else if (co64) for (let i = 0, n = v.getUint32(co64.body + 4); i < n; i++) chunkOffsets.push(Number(v.getBigUint64(co64.body + 8 + i * 8)));
  else return null;

  const stsc = child(v, stbl, 'stsc')!;
  const stscN = v.getUint32(stsc.body + 4);
  const offsets = new Float64Array(count);
  let s = 0;
  for (let e = 0; e < stscN; e++) {
    const first = v.getUint32(stsc.body + 8 + e * 12) - 1;
    const per = v.getUint32(stsc.body + 12 + e * 12);
    const next = e + 1 < stscN ? v.getUint32(stsc.body + 8 + (e + 1) * 12) - 1 : chunkOffsets.length;
    for (let c = first; c < next && s < count; c++) {
      let o = chunkOffsets[c];
      for (let k = 0; k < per && s < count; k++, s++) {
        offsets[s] = o;
        o += sizes[s];
      }
    }
  }

  const stts = child(v, stbl, 'stts')!;
  const times = new Float64Array(count + 1);
  let t = 0;
  s = 0;
  for (let e = 0, n = v.getUint32(stts.body + 4); e < n; e++) {
    const c = v.getUint32(stts.body + 8 + e * 8);
    const d = v.getUint32(stts.body + 12 + e * 8);
    for (let k = 0; k < c && s < count; k++, s++) {
      times[s] = t;
      t += d;
    }
  }
  times[count] = t;
  const duration = t / timescale;

  const firstAt = (sec: number) => {
    const target = sec * timescale;
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m] < target) lo = m + 1;
      else hi = m;
    }
    return lo;
  };

  async function decodeRange(from: number, to: number, rate: number) {
    // One frame of pre-roll so the first output frame isn't garbage.
    const a = Math.max(0, firstAt(from) - 1);
    const b = Math.min(count, firstAt(to));
    const skipUntil = from * 1e6;

    // Read the needed bytes in a few contiguous runs.
    const data: Uint8Array[] = new Array(b - a);
    let i = a;
    while (i < b) {
      let j = i + 1;
      while (j < b && offsets[j] - (offsets[j - 1] + sizes[j - 1]) < 65536 && offsets[j] + sizes[j] - offsets[i] < 16 * 1024 * 1024) j++;
      const base = offsets[i];
      const buf = new Uint8Array(await file.slice(base, offsets[j - 1] + sizes[j - 1]).arrayBuffer());
      for (let k = i; k < j; k++) data[k - a] = buf.subarray(offsets[k] - base, offsets[k] - base + sizes[k]);
      i = j;
    }

    const parts: Float32Array[] = [];
    let outRate = config.sampleRate;
    let error: any = null;
    const dec = new (window as any).AudioDecoder({
      output: (ad: any) => {
        outRate = ad.sampleRate;
        const n = ad.numberOfFrames;
        const ch = ad.numberOfChannels;
        const mono = new Float32Array(n);
        const tmp = new Float32Array(n);
        for (let c = 0; c < ch; c++) {
          ad.copyTo(tmp, { planeIndex: c, format: 'f32-planar' });
          for (let k = 0; k < n; k++) mono[k] += tmp[k] / ch;
        }
        if (ad.timestamp + (n / outRate) * 1e6 > skipUntil) {
          const drop = ad.timestamp < skipUntil ? Math.floor(((skipUntil - ad.timestamp) / 1e6) * outRate) : 0;
          parts.push(drop ? mono.subarray(drop) : mono);
        }
        ad.close();
      },
      error: (e: any) => (error = e),
    });
    dec.configure(config);
    for (let k = a; k < b; k++) {
      dec.decode(new (window as any).EncodedAudioChunk({ type: 'key', timestamp: Math.round((times[k] / timescale) * 1e6), data: data[k - a] }));
      if (dec.decodeQueueSize > 200) await new Promise((r) => setTimeout(r, 0));
    }
    await dec.flush();
    dec.close();
    if (error) throw error;

    const total = parts.reduce((n, p) => n + p.length, 0);
    const pcm = new Float32Array(total);
    let o = 0;
    for (const p of parts) {
      pcm.set(p, o);
      o += p.length;
    }
    return resample(pcm, outRate, rate);
  }

  return { duration, decodeRange };
}

/** Resample mono PCM with the browser's own (band-limited) resampler. */
export async function resample(pcm: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (from === to || !pcm.length) return pcm;
  const len = Math.max(1, Math.ceil((pcm.length * to) / from));
  const ctx = new OfflineAudioContext(1, len, to);
  const buf = ctx.createBuffer(1, pcm.length, from);
  buf.copyToChannel(pcm as any, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
  return (await ctx.startRendering()).getChannelData(0);
}
