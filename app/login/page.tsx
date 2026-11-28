'use client';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Bezel, Eyebrow, NubButton } from '@/components/ui';

function LoginForm() {
  const params = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      const next = params.get('next');
      window.location.href = next && next.startsWith('/') ? next : '/';
    } else {
      setError(data.error || 'Login failed');
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <div className="reveal">
        <div className="brand" style={{ padding: 0, marginBottom: 48 }}>
          <span className="brand-mark" />
          Debrief
        </div>
        <h1 className="display" style={{ marginTop: 24 }}>
          Hear what really happened on the call.
        </h1>
        <p className="lede" style={{ marginTop: 24 }}>
          Evidence-based coaching from your own recordings, judged by the books that shaped modern selling.
        </p>
      </div>

      <Bezel delay={2} style={{ maxWidth: 440, width: '100%', justifySelf: 'end' }} core="tight">
        <form onSubmit={submit} style={{ padding: 14 }}>
          <h2 className="h3" style={{ marginBottom: 4 }}>Sign in</h2>
          <p className="small faint" style={{ marginBottom: 28 }}>Only you have access.</p>
          <div className="stack">
            <label className="field">
              <span>Username</span>
              <input className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
            </label>
            <label className="field">
              <span>Password</span>
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <div className="alert error">{error}</div>}
            <div style={{ paddingTop: 8 }}>
              <NubButton type="submit" disabled={busy || !username || !password} style={{ width: '100%', justifyContent: 'space-between' }}>
                {busy ? 'Signing in…' : 'Continue'}
              </NubButton>
            </div>
          </div>
        </form>
      </Bezel>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
