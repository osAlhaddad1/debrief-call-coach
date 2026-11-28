import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api';
import { deleteAnalysis, getAnalysis, saveAnalysis } from '@/lib/store';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Ctx) {
  try {
    const a = await getAnalysis((await params).id);
    return a ? ok(a) : fail('Analysis not found', 404);
  } catch (e) {
    return fail(e);
  }
}

// Save your own reflections on a report.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const a = await getAnalysis((await params).id);
    if (!a) return fail('Analysis not found', 404);
    const b = await req.json();
    if (typeof b.notes === 'string') a.notes = b.notes.slice(0, 20000);
    await saveAnalysis(a);
    return ok(a);
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  try {
    await deleteAnalysis((await params).id);
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
