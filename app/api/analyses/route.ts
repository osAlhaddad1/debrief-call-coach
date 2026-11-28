import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api';
import { listAnalyses } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const recordingId = req.nextUrl.searchParams.get('recordingId') || undefined;
    return ok(await listAnalyses(recordingId));
  } catch (e) {
    return fail(e);
  }
}
