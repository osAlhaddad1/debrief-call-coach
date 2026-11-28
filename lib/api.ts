import { NextResponse } from 'next/server';

export function ok(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function fail(err: unknown, status = 500) {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[api]', message);
  return NextResponse.json({ error: message }, { status });
}

export function newId() {
  const t = Date.now().toString(36);
  const r = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(36).padStart(2, '0'))
    .join('')
    .slice(0, 8);
  return `${t}${r}`;
}

export const isMock = () => process.env.MOCK_AI === '1' || process.env.MOCK_AI === 'true';
