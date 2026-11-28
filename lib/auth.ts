// Edge-safe (works in middleware and in route handlers).
export const COOKIE = 'cc_session';
const enc = new TextEncoder();

function secret() {
  return (
    process.env.AUTH_SECRET ||
    `cc:${process.env.APP_USERNAME || ''}:${process.env.APP_PASSWORD || ''}`
  );
}

async function hmac(msg: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createToken(days = 30) {
  const exp = String(Date.now() + days * 86_400_000);
  return `${exp}.${await hmac(exp)}`;
}

export async function verifyToken(token?: string | null) {
  if (!token) return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(exp));
}

export function credentialsConfigured() {
  return Boolean(process.env.APP_USERNAME && process.env.APP_PASSWORD);
}
