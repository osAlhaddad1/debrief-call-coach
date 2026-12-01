import { NextRequest } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { del } from '@vercel/blob';
import { fail, ok } from '@/lib/api';
import { deleteRecording, getRecording, updateRecordingMeta, updateSegments } from '@/lib/store';
import type { Segment } from '@/lib/types';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Ctx) {
  try {
    const rec = await getRecording((await params).id);
    return rec ? ok(rec) : fail('Recording not found', 404);
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const b = await req.json();
    const patch: any = {};
    if (typeof b.title === 'string') patch.title = b.title.slice(0, 140);
    if (b.context) patch.context = b.context;
    if (typeof b.callDate === 'string') patch.callDate = b.callDate;
    if (Array.isArray(b.segments)) {
      const segs: Segment[] = b.segments.map((s: any) => ({
        start: Number(s.start) || 0,
        end: Number(s.end) || 0,
        text: String(s.text || ''),
        speaker: s.speaker === 'you' || s.speaker === 'them' ? s.speaker : '?',
        ...(Number.isInteger(s.voice) ? { voice: s.voice } : {}),
      }));
      await updateSegments(id, segs);
      patch.speakersLabeled = segs.some((s) => s.speaker !== '?');
    }
    const meta = await updateRecordingMeta(id, patch);
    return ok(meta);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const rec = await getRecording(id);
    if (rec?.audioUrl) {
      try {
        if (rec.audioUrl.startsWith('/api/audio/local')) {
          const f = new URL(rec.audioUrl, 'http://x').searchParams.get('f') || '';
          await fs.unlink(path.join(process.cwd(), '.data', 'audio', path.basename(f)));
        } else if (process.env.BLOB_READ_WRITE_TOKEN) {
          await del(rec.audioUrl);
        }
      } catch {
        /* audio already gone */
      }
    }
    await deleteRecording(id);
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
