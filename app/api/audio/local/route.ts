import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';
import { fail, ok } from '@/lib/api';

// Local-development audio storage (used only when Vercel Blob isn't configured).
const dir = path.join(process.cwd(), '.data', 'audio');
const safe = (n: string) => n.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);

export async function POST(req: NextRequest) {
  try {
    if (process.env.VERCEL) return fail('Connect Vercel Blob storage to upload audio.', 400);
    const form = await req.formData();
    const file = form.get('file') as File;
    const name = safe(`${form.get('id') || Date.now()}-${file.name}`);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, name), Buffer.from(await file.arrayBuffer()));
    return ok({ url: `/api/audio/local?f=${encodeURIComponent(name)}` });
  } catch (e) {
    return fail(e);
  }
}

export async function GET(req: NextRequest) {
  const f = safe(req.nextUrl.searchParams.get('f') || '');
  try {
    const buf = await fs.readFile(path.join(dir, f));
    const type = f.endsWith('.wav') ? 'audio/wav' : f.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg';
    return new NextResponse(buf, { headers: { 'Content-Type': type, 'Accept-Ranges': 'bytes' } });
  } catch {
    return new NextResponse('Not found', { status: 404 });
  }
}

export async function DELETE(req: NextRequest) {
  const f = safe(req.nextUrl.searchParams.get('f') || '');
  await fs.unlink(path.join(dir, f)).catch(() => {});
  return ok({ ok: true });
}
