import { NextRequest } from 'next/server';
import { fail, isMock, ok } from '@/lib/api';
import { labelSpeakers } from '@/lib/analysis';
import { resolveModels } from '@/lib/openrouter';
import { getRecording, getSettings, updateRecordingMeta, updateSegments } from '@/lib/store';
import type { Speaker } from '@/lib/types';

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Uses the AI to guess which transcript lines are "you" vs "them".
// Long calls are done over several requests: the response says where to continue (`next`).
export async function POST(req: NextRequest, { params }: Ctx) {
  const started = Date.now();
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const from = Math.max(0, Number(body?.from) || 0);
    const rec = await getRecording(id);
    if (!rec) return fail('Recording not found', 404);

    let labels: Speaker[];
    let next: number | null = null;
    if (isMock()) labels = rec.segments.map((_, i) => (i % 2 === 0 ? 'you' : 'them'));
    else {
      const settings = await getSettings();
      // Stop starting new chunks after ~3 minutes so we finish well inside the 5-minute limit.
      ({ labels, next } = await labelSpeakers(rec.segments, rec.context, await resolveModels(settings.model), {
        from,
        deadline: started + 180_000,
      }));
    }
    const segments = rec.segments.map((s, i) => ({ ...s, speaker: labels[i] || s.speaker || '?' }));
    await updateSegments(id, segments);
    if (next === null) await updateRecordingMeta(id, { speakersLabeled: true });
    return ok({ segments, next, total: segments.length });
  } catch (e) {
    return fail(e);
  }
}
