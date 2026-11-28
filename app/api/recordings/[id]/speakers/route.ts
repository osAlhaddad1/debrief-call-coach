import { NextRequest } from 'next/server';
import { fail, isMock, ok } from '@/lib/api';
import { labelSpeakers } from '@/lib/analysis';
import { resolveModels } from '@/lib/openrouter';
import { getRecording, getSettings, updateRecordingMeta, updateSegments } from '@/lib/store';
import type { Speaker } from '@/lib/types';

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Uses the AI to guess which transcript lines are "you" vs "them".
export async function POST(_: NextRequest, { params }: Ctx) {
  try {
    const { id } = await params;
    const rec = await getRecording(id);
    if (!rec) return fail('Recording not found', 404);

    let labels: Speaker[];
    if (isMock()) labels = rec.segments.map((_, i) => (i % 2 === 0 ? 'you' : 'them'));
    else {
      const settings = await getSettings();
      labels = await labelSpeakers(rec.segments, rec.context, await resolveModels(settings.model));
    }
    const segments = rec.segments.map((s, i) => ({ ...s, speaker: labels[i] || '?' }));
    await updateSegments(id, segments);
    await updateRecordingMeta(id, { speakersLabeled: true });
    return ok({ segments });
  } catch (e) {
    return fail(e);
  }
}
