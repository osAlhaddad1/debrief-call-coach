import { NextRequest } from 'next/server';
import { fail, newId, ok } from '@/lib/api';
import { listRecordings, saveRecording } from '@/lib/store';
import type { Recording, Segment } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return ok(await listRecordings());
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const segments: Segment[] = (b.segments || []).map((s: any) => ({
      start: Number(s.start) || 0,
      end: Number(s.end) || 0,
      text: String(s.text || '').trim(),
      speaker: s.speaker === 'you' || s.speaker === 'them' ? s.speaker : '?',
      ...(Number.isInteger(s.voice) ? { voice: s.voice } : {}),
    }));
    if (!segments.length) return fail('The transcript is empty — nothing to analyse.', 400);
    const rec: Recording = {
      id: b.id || newId(),
      title: String(b.title || 'Untitled call').slice(0, 140),
      createdAt: Date.now(),
      callDate: b.callDate || undefined,
      duration: Number(b.duration) || segments[segments.length - 1].end,
      audioUrl: b.audioUrl || null,
      source: b.source === 'text' ? 'text' : 'audio',
      language: b.language,
      context: b.context || {},
      speakersLabeled: segments.some((s) => s.speaker !== '?'),
      analysisCount: 0,
      lastScore: null,
      segments,
    };
    await saveRecording(rec);
    return ok(rec);
  } catch (e) {
    return fail(e);
  }
}
