import { NextRequest } from 'next/server';
import { fail, isMock, newId, ok } from '@/lib/api';
import { mockResult, runAnalysis } from '@/lib/analysis';
import { getBook } from '@/lib/books';
import { resolveModels } from '@/lib/openrouter';
import { getRecording, getSettings, saveAnalysis } from '@/lib/store';
import type { Analysis, BookRef } from '@/lib/types';

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const b = await req.json();
    const rec = await getRecording(b.recordingId);
    if (!rec) return fail('Recording not found', 404);

    const books: BookRef[] = [
      ...(b.bookIds || [])
        .map((id: string) => getBook(id))
        .filter(Boolean)
        .map((x: any) => ({ id: x.id, title: x.title, author: x.author })),
      ...(b.customBooks || [])
        .filter((c: any) => c?.title)
        .map((c: any, i: number) => ({
          id: `custom-${i + 1}`,
          title: String(c.title).slice(0, 120),
          author: String(c.author || 'unknown').slice(0, 80),
          custom: true,
        })),
    ];
    if (!books.length) return fail('Pick at least one book.', 400);
    if (books.length > 4) return fail('Pick at most 4 books per analysis (for depth). You can run more later.', 400);

    const settings = await getSettings();
    const language = b.reportLanguage || settings.reportLanguage || 'English';
    const focus = b.focus ? String(b.focus).slice(0, 600) : undefined;

    let result, model;
    let cost = 0;
    if (isMock()) {
      await new Promise((r) => setTimeout(r, 1500));
      result = mockResult(books, rec.segments);
      model = 'mock/demo';
    } else {
      ({ result, model, cost } = await runAnalysis({
        rec,
        books,
        focus,
        language,
        // Long calls need a big context window: transcript (~3.5 chars per token) + books + 16k reply.
        models: await resolveModels(
          b.model || settings.model,
          Math.ceil(rec.segments.reduce((n, s) => n + s.text.length + 12, 0) / 3.2) + 30000,
        ),
      }));
    }

    const analysis: Analysis = {
      id: newId(),
      recordingId: rec.id,
      createdAt: Date.now(),
      model,
      cost: cost || undefined,
      books,
      focus,
      reportLanguage: language,
      result,
    };
    await saveAnalysis(analysis);
    return ok(analysis);
  } catch (e) {
    return fail(e);
  }
}
