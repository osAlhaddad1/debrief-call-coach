'use client';
import { useEffect, useState } from 'react';
import { scoreLabel } from '@/lib/format';

export default function ScoreRing({ score, size = 200 }: { score: number | null; size?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setShown(score ?? 0), 150);
    return () => clearTimeout(t);
  }, [score]);
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const ticks = Array.from({ length: 60 });
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5eead4" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
        {ticks.map((_, i) => {
          const a = (i / ticks.length) * Math.PI * 2;
          const r1 = r + 9, r2 = r + 6;
          return (
            <line key={i} x1={size / 2 + Math.cos(a) * r1} y1={size / 2 + Math.sin(a) * r1} x2={size / 2 + Math.cos(a) * r2} y2={size / 2 + Math.sin(a) * r2} stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
          );
        })}
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="6" />
        <circle
          className="arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(c * shown) / 100} ${c}`}
          style={{ filter: 'drop-shadow(0 0 10px rgba(94,234,212,0.45))' }}
        />
      </svg>
      <div className="val">
        <div>
          <b>{score ?? '—'}</b>
          <span>{scoreLabel(score)}</span>
        </div>
      </div>
    </div>
  );
}
