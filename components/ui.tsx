'use client';
import { useEffect, useState } from 'react';
import { BOOKS } from '@/lib/books';

/* Ultra-light line icons (1.25px stroke). */
const PATHS: Record<string, string> = {
  arrow: 'M7 17L17 7M9 7h8v8',
  back: 'M15 18l-6-6 6-6',
  upload: 'M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3',
  wave: 'M3 12h2m3-5v10m4-13v16m4-11v6m4-3h1',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5v14M16 5v14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  book: 'M5 4.5A1.5 1.5 0 016.5 3H19v15H6.5A1.5 1.5 0 005 19.5v-15zM5 19.5A1.5 1.5 0 006.5 21H19',
  spark: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6',
  quote: 'M7 7h4v4c0 3-1.5 5-4 6m7-10h4v4c0 3-1.5 5-4 6',
  text: 'M4 6h16M4 12h16M4 18h10',
  trash: 'M5 7h14M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  print: 'M7 9V3h10v6M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 14h10v7H7z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4z',
  logout: 'M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 16l-4-4 4-4M6 12h10',
  chart: 'M4 19h16M7 15l4-5 3 3 5-7',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zm0-5a4 4 0 100-8 4 4 0 000 8z',
};

export function Icon({ name, size = 18, stroke = 1.25 }: { name: keyof typeof PATHS | string; size?: number; stroke?: number }) {
  const fill = name === 'play';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={fill ? 0 : stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Machined double-bezel container: outer shell + inner core. */
export function Bezel({
  children,
  className = '',
  core = '',
  style,
  coreStyle,
  reveal = true,
  delay,
}: {
  children: React.ReactNode;
  className?: string;
  core?: string;
  style?: React.CSSProperties;
  coreStyle?: React.CSSProperties;
  reveal?: boolean;
  delay?: 1 | 2 | 3 | 4;
}) {
  return (
    <div className={`bezel ${reveal ? 'reveal' : ''} ${delay ? `d${delay}` : ''} ${className}`} style={style}>
      <div className={`core ${core}`} style={coreStyle}>
        {children}
      </div>
    </div>
  );
}

/** Pill button with a nested circular trailing icon. */
export function NubButton({
  children,
  icon = 'arrow',
  className = 'primary',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string }) {
  return (
    <button className={`btn lg ${className}`} {...rest}>
      {children}
      <span className="nub">
        <Icon name={icon} size={16} />
      </span>
    </button>
  );
}

export function Eyebrow({ children, pulse }: { children: React.ReactNode; pulse?: boolean }) {
  return (
    <span className="eyebrow">
      {pulse && <span className="pulse" />}
      {children}
    </span>
  );
}

/** Scroll-entry reveals via IntersectionObserver (also catches elements added later). */
export function RevealObserver() {
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );
    const scan = () => document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return null;
}

/* ---------- book covers ---------- */
const customCache = new Map<string, string | null>();

export function Cover({ bookId, title, author, size = '' }: { bookId?: string; title: string; author?: string; size?: '' | 'sm' | 'lg' }) {
  const known = bookId ? BOOKS.find((b) => b.id === bookId) : undefined;
  const [src, setSrc] = useState<string | null>(known?.cover || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (known) return;
    const key = `${title}|${author || ''}`;
    if (customCache.has(key)) {
      setSrc(customCache.get(key)!);
      return;
    }
    // Look up a cover for books typed in by hand.
    const q = new URLSearchParams({ title, fields: 'cover_i', limit: '1' });
    if (author && author !== 'unknown') q.set('author', author);
    fetch(`https://openlibrary.org/search.json?${q}`)
      .then((r) => r.json())
      .then((d) => {
        const id = d?.docs?.[0]?.cover_i;
        const url = id ? `https://covers.openlibrary.org/b/id/${id}-L.jpg` : null;
        customCache.set(key, url);
        setSrc(url);
      })
      .catch(() => customCache.set(key, null));
  }, [known, title, author]);

  return (
    <span className={`cover ${size}`}>
      {(!src || failed) && (
        <span className="fallback">
          <b>{title}</b>
          <span>{known?.author || author}</span>
        </span>
      )}
      {src && !failed && <img src={src} alt={`Cover of ${title}`} loading="lazy" onError={() => setFailed(true)} />}
    </span>
  );
}
