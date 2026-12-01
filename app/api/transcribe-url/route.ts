import { NextRequest } from 'next/server';
import { fail, isMock, ok } from '@/lib/api';
import { mockSegments } from '@/lib/analysis';
import { transcribeUrl } from '@/lib/deepgram';

export const maxDuration = 300;

// Transcribes a recording that is already stored in Vercel Blob, with speakers recognised by voice
// (Deepgram Nova-3 via OpenRouter). On failure the browser falls back to Whisper.
export async function POST(req: NextRequest) {
  const started = Date.now();
  try {
    const b = await req.json();
    const url = String(b?.url || '');
    if (!/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(url) && !isMock()) return fail('Only audio stored by this app can be transcribed.', 400);

    if (isMock()) {
      await new Promise((r) => setTimeout(r, 1500));
      const segments = mockSegments(0, 120).map((s, i) => ({ ...s, voice: i % 2 }));
      return ok({ segments, duration: 120, diarized: true, engine: 'mock' });
    }

    const r = await transcribeUrl(url, String(b?.language || 'auto'), started + 285_000);
    return ok({ ...r, engine: 'deepgram' });
  } catch (e) {
    return fail(e, 502);
  }
}
