import { Redis } from '@upstash/redis';
import { promises as fs } from 'fs';
import path from 'path';
import {
  Analysis,
  DEFAULT_SETTINGS,
  Recording,
  RecordingMeta,
  Segment,
  Settings,
} from './types';

/* ------------------------------------------------------------------ */
/*  Tiny key/value + sorted-index layer.                               */
/*  Cloud: Upstash Redis.  Local dev: a JSON file in ./.data           */
/* ------------------------------------------------------------------ */

interface KV {
  get<T>(key: string): Promise<T | null>;
  mget<T>(keys: string[]): Promise<(T | null)[]>;
  set(key: string, value: unknown): Promise<void>;
  del(...keys: string[]): Promise<void>;
  idxAdd(idx: string, id: string, score: number): Promise<void>;
  idxRem(idx: string, id: string): Promise<void>;
  idxList(idx: string): Promise<string[]>; // newest first
}

const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export function storageMode(): 'redis' | 'file' | 'none' {
  if (redisUrl && redisToken) return 'redis';
  if (process.env.VERCEL) return 'none'; // Vercel's filesystem is read-only
  return 'file';
}

function redisKV(): KV {
  const r = new Redis({ url: redisUrl!, token: redisToken! });
  return {
    get: (k) => r.get(k),
    mget: async (keys) => (keys.length ? r.mget(...keys) : []),
    set: async (k, v) => {
      await r.set(k, v);
    },
    del: async (...keys) => {
      if (keys.length) await r.del(...keys);
    },
    idxAdd: async (idx, id, score) => {
      await r.zadd(idx, { score, member: id });
    },
    idxRem: async (idx, id) => {
      await r.zrem(idx, id);
    },
    idxList: async (idx) => (await r.zrange<string[]>(idx, 0, -1, { rev: true })) || [],
  };
}

function fileKV(): KV {
  const dir = path.join(process.cwd(), '.data');
  const file = path.join(dir, 'db.json');
  type Data = { kv: Record<string, unknown>; idx: Record<string, Record<string, number>> };
  let lock: Promise<unknown> = Promise.resolve();

  async function read(): Promise<Data> {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
      return { kv: {}, idx: {} };
    }
  }
  async function write(d: Data) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, JSON.stringify(d));
  }
  function mutate(fn: (d: Data) => void) {
    const next = lock.then(async () => {
      const d = await read();
      fn(d);
      await write(d);
    });
    lock = next.catch(() => {});
    return next;
  }
  return {
    get: async (k) => ((await read()).kv[k] as any) ?? null,
    mget: async (keys) => {
      const d = await read();
      return keys.map((k) => (d.kv[k] as any) ?? null);
    },
    set: (k, v) => mutate((d) => void (d.kv[k] = v)),
    del: (...keys) => mutate((d) => keys.forEach((k) => delete d.kv[k])),
    idxAdd: (idx, id, score) =>
      mutate((d) => {
        d.idx[idx] = d.idx[idx] || {};
        d.idx[idx][id] = score;
      }),
    idxRem: (idx, id) => mutate((d) => void (d.idx[idx] && delete d.idx[idx][id])),
    idxList: async (idx) => {
      const m = (await read()).idx[idx] || {};
      return Object.keys(m).sort((a, b) => m[b] - m[a]);
    },
  };
}

let _kv: KV | null = null;
function kv(): KV {
  if (_kv) return _kv;
  const mode = storageMode();
  if (mode === 'none')
    throw new Error(
      'Cloud database is not connected. In Vercel, open your project → Storage → connect an Upstash Redis database, then redeploy.',
    );
  _kv = mode === 'redis' ? redisKV() : fileKV();
  return _kv;
}

/* ------------------------------------------------------------------ */
/*  Domain functions                                                   */
/* ------------------------------------------------------------------ */

export async function listRecordings(): Promise<RecordingMeta[]> {
  const ids = await kv().idxList('recs');
  const metas = await kv().mget<RecordingMeta>(ids.map((id) => `rec:${id}`));
  return metas.filter(Boolean) as RecordingMeta[];
}

export async function getRecording(id: string): Promise<Recording | null> {
  const [meta, segs] = await kv().mget<any>([`rec:${id}`, `seg:${id}`]);
  if (!meta) return null;
  return { ...(meta as RecordingMeta), segments: (segs as Segment[]) || [] };
}

export async function saveRecording(rec: Recording) {
  const { segments, ...meta } = rec;
  await kv().set(`rec:${rec.id}`, meta);
  await kv().set(`seg:${rec.id}`, segments || []);
  await kv().idxAdd('recs', rec.id, rec.createdAt);
}

export async function updateRecordingMeta(id: string, patch: Partial<RecordingMeta>) {
  const meta = await kv().get<RecordingMeta>(`rec:${id}`);
  if (!meta) throw new Error('Recording not found');
  const next = { ...meta, ...patch, id };
  await kv().set(`rec:${id}`, next);
  return next;
}

export async function updateSegments(id: string, segments: Segment[]) {
  await kv().set(`seg:${id}`, segments);
}

export async function deleteRecording(id: string) {
  const anaIds = await kv().idxList(`anas:${id}`);
  for (const a of anaIds) await kv().idxRem('anas', a);
  await kv().del(`rec:${id}`, `seg:${id}`, `anas:${id}`, ...anaIds.map((a) => `ana:${a}`));
  await kv().idxRem('recs', id);
}

export async function listAnalyses(recordingId?: string): Promise<Analysis[]> {
  const ids = await kv().idxList(recordingId ? `anas:${recordingId}` : 'anas');
  const items = await kv().mget<Analysis>(ids.map((id) => `ana:${id}`));
  return items.filter(Boolean) as Analysis[];
}

export async function getAnalysis(id: string) {
  return kv().get<Analysis>(`ana:${id}`);
}

export async function saveAnalysis(a: Analysis) {
  await kv().set(`ana:${a.id}`, a);
  await kv().idxAdd(`anas:${a.recordingId}`, a.id, a.createdAt);
  await kv().idxAdd('anas', a.id, a.createdAt);
  await refreshRecordingStats(a.recordingId);
}

export async function deleteAnalysis(id: string) {
  const a = await getAnalysis(id);
  if (!a) return;
  await kv().del(`ana:${id}`);
  await kv().idxRem(`anas:${a.recordingId}`, id);
  await kv().idxRem('anas', id);
  await refreshRecordingStats(a.recordingId);
}

async function refreshRecordingStats(recordingId: string) {
  const list = await listAnalyses(recordingId);
  try {
    await updateRecordingMeta(recordingId, {
      analysisCount: list.length,
      lastScore: list[0]?.result?.overallScore ?? null,
    });
  } catch {
    /* recording deleted */
  }
}

export async function getSettings(): Promise<Settings> {
  const s = await kv().get<Settings>('settings');
  return { ...DEFAULT_SETTINGS, ...(s || {}), profile: { ...(s?.profile || {}) } };
}

export async function saveSettings(s: Settings) {
  await kv().set('settings', s);
}
