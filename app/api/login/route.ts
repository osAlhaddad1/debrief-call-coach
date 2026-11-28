import { NextRequest, NextResponse } from 'next/server';
import { COOKIE, createToken, credentialsConfigured, safeEqual } from '@/lib/auth';

export async function POST(req: NextRequest) {
  if (!credentialsConfigured())
    return NextResponse.json(
      { error: 'APP_USERNAME and APP_PASSWORD are not set on the server yet. Add them as environment variables.' },
      { status: 500 },
    );
  const { username = '', password = '' } = await req.json().catch(() => ({}));
  const good =
    safeEqual(String(username).trim().toLowerCase(), process.env.APP_USERNAME!.trim().toLowerCase()) &&
    safeEqual(String(password), process.env.APP_PASSWORD!);

  if (!good) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return NextResponse.json({ error: 'Wrong username or password.' }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await createToken(30), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 30 * 86400,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
