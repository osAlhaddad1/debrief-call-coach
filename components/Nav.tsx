'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from './ui';

const LINKS = [
  { href: '/', label: 'Calls' },
  { href: '/new', label: 'New analysis' },
  { href: '/progress', label: 'Progress' },
  { href: '/settings', label: 'Settings' },
];

export default function Nav() {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  if (path === '/login') return null;
  const active = (h: string) => (h === '/' ? path === '/' || path.startsWith('/r/') : path.startsWith(h));

  async function logout() {
    await fetch('/api/login', { method: 'DELETE' });
    router.push('/login');
  }

  return (
    <>
      <div className="nav-wrap">
        <nav className="nav">
          <Link href="/" className="brand">
            <span className="brand-mark" />
            Debrief
          </Link>
          <div className="nav-links">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={`nav-link ${active(l.href) ? 'active' : ''}`}>
                {l.label}
              </Link>
            ))}
          </div>
          <button className="btn ghost sm logout" onClick={logout} title="Log out" style={{ padding: 9 }}>
            <Icon name="logout" size={16} />
          </button>
          <button className={`burger ${open ? 'open' : ''}`} onClick={() => setOpen((o) => !o)} aria-label="Menu">
            <i />
            <i />
          </button>
        </nav>
      </div>
      <div className={`menu ${open ? 'open' : ''}`}>
        <span className="eyebrow" style={{ alignSelf: 'flex-start', marginBottom: 20 }}>Menu</span>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} style={{ color: active(l.href) ? 'var(--text)' : 'var(--text-2)' }}>
            {l.label}
          </Link>
        ))}
        <button onClick={logout} style={{ color: 'var(--text-3)', fontSize: 28 }}>
          Log out
        </button>
      </div>
    </>
  );
}
