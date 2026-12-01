import { NextRequest } from 'next/server';
import { fail, isMock, ok } from '@/lib/api';
import { mockSegments } from '@/lib/analysis';
import { SttError, transcribePiece } from '@/lib/deepgram';

export const maxDuration = 300;

// Receives one audio chunk (< 4 MB) from the browser and transcribes it:
// engine=deepgram → Deepgram Nova-3 via OpenRouter, with speakers recognised by voice (returns words);
// otherwise Groq's free Whisper API (returns segments).
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const file = form.get('file') as File | null;
    if (!file) return fail('No audio chunk received', 400);
    const language = String(form.get('language') || 'auto');
    const prompt = String(form.get('prompt') || '');

    const engine = String(form.get('engine') || 'whisper');

    if (engine === 'deepgram') {
      if (isMock()) {
        await new Promise((r) => setTimeout(r, 300));
        const words = mockSegments(0, 100).flatMap((s, i) =>
          s.text.split(' ').map((w, j, all) => ({ word: w, start: s.start + (j / all.length) * (s.end - s.start), end: s.start + ((j + 1) / all.length) * (s.end - s.start), speaker: i % 2 })),
        );
        return ok({ duration: 100, words });
      }
      try {
        return ok(await transcribePiece(file, file.name || 'chunk.wav', language));
      } catch (e) {
        if (e instanceof SttError) return Response.json({ error: e.message, retryAfter: e.retryAfter || null }, { status: e.status });
        throw e;
      }
    }

    if (isMock()) {
      await new Promise((r) => setTimeout(r, 600));
      return ok({ duration: 60, segments: mockSegments(0, 60) });
    }

    const key = process.env.GROQ_API_KEY;
    if (!key) return fail('GROQ_API_KEY is not set (needed for speech-to-text).', 500);

    const fd = new FormData();
    fd.append('file', file, file.name || 'chunk.mp3');
    fd.append('model', process.env.GROQ_MODEL || 'whisper-large-v3');
    fd.append('response_format', 'verbose_json');
    fd.append('temperature', '0');
    if (language && language !== 'auto') fd.append('language', language);
    if (prompt) fd.append('prompt', prompt.slice(0, 400));

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Transcription failed (${res.status})`;
      // Groq says e.g. "Please try again in 12m3.5s" — more precise than the header.
      const m = msg.match(/try again in\s+(?:(\d+)h)?\s*(?:(\d+)m(?!s))?\s*(?:([\d.]+)s)?/i);
      const fromMsg = m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
      return Response.json(
        { error: msg, retryAfter: fromMsg || Number(res.headers.get('retry-after')) || null },
        { status: res.status },
      );
    }
    const segments = (data.segments || [])
      .map((s: any) => ({ start: s.start, end: s.end, text: String(s.text || '').trim() }))
      .filter((s: any) => s.text);
    return ok({ duration: data.duration || segments[segments.length - 1]?.end || 0, segments, language: data.language });
  } catch (e) {
    return fail(e);
  }
}
