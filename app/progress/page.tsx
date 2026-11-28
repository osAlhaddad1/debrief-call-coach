'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Bezel, Eyebrow, Icon } from '@/components/ui';
import { api } from '@/lib/client';
import { fmtDate } from '@/lib/format';
import type { Analysis, RecordingMeta } from '@/lib/types';

function Trend({ points }: { points: { label: string; value: number; href: string }[] }) {
  const W = 1000, H = 280, P = 36;
  if (points.length < 2) return <p className="muted small" style={{ padding: '40px 0' }}>Analyse at least two calls to see your trend line.</p>;
  const x = (i: number) => P + (i * (W - P * 2)) / (points.length - 1);
  const y = (v: number) => H - P - (v / 100) * (H - P * 2);
  // 3-call rolling average smooths out run-to-run noise.
  const avg = points.map((_, i) => {
    const w = points.slice(Math.max(0, i - 2), i + 1);
    return w.reduce((a, p) => a + p.value, 0) / w.length;
  });
  const line = avg.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Score trend">
      <defs>
        <linearGradient id="tl" x1="0" x2="1">
          <stop offset="0" stopColor="#5eead4" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
        <linearGradient id="ta" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="rgba(94,234,212,0.22)" />
          <stop offset="1" stopColor="rgba(94,234,212,0)" />
        </linearGradient>
      </defs>
      {[40, 60, 80].map((g) => (
        <g key={g}>
          <line x1={P} x2={W - P} y1={y(g)} y2={y(g)} stroke="rgba(255,255,255,0.07)" strokeDasharray="2 6" />
          <text x={4} y={y(g) + 4}>{g}</text>
        </g>
      ))}
      <polygon fill="url(#ta)" points={`${x(0)},${H - P} ${line} ${x(points.length - 1)},${H - P}`} />
      <polyline fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="1" points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} />
      <polyline fill="none" stroke="url(#tl)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={line} style={{ filter: 'drop-shadow(0 0 8px rgba(94,234,212,0.5))' }} />
      {points.map((p, i) => (
        <a key={i} href={p.href}>
          <circle cx={x(i)} cy={y(p.value)} r="5" fill="#050505" stroke="rgba(255,255,255,0.5)" strokeWidth="1.25">
            <title>{`${p.label}: ${p.value}`}</title>
          </circle>
        </a>
      ))}
    </svg>
  );
}

export default function Progress() {
  const [analyses, setAnalyses] = useState<Analysis[] | null>(null);
  const [recs, setRecs] = useState<RecordingMeta[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api<Analysis[]>('/api/analyses'), api<RecordingMeta[]>('/api/recordings')])
      .then(([a, r]) => {
        setAnalyses(a);
        setRecs(r);
      })
      .catch((e) => setError(e.message));
  }, []);

  const data = useMemo(() => {
    if (!analyses) return null;
    const byRec = new Map<string, Analysis[]>();
    analyses.forEach((a) => byRec.set(a.recordingId, [...(byRec.get(a.recordingId) || []), a]));
    const calls = recs
      .filter((r) => byRec.has(r.id))
      .map((r) => {
        const list = byRec.get(r.id)!;
        const scores = list.map((a) => a.result.overallScore).filter((s): s is number => s != null);
        return { rec: r, list, score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null };
      })
      .sort((a, b) => (a.rec.callDate || '').localeCompare(b.rec.callDate || '') || a.rec.createdAt - b.rec.createdAt);

    const skillAvg = (from: Analysis[], key: 'salesSkills' | 'communicationSkills') => {
      const m = new Map<string, number[]>();
      from.forEach((a) => a.result[key].forEach((s) => s.score != null && m.set(s.skill, [...(m.get(s.skill) || []), s.score])));
      return m;
    };
    const recent = calls.slice(-5).flatMap((c) => c.list);
    const earlier = calls.slice(-10, -5).flatMap((c) => c.list);
    const skills = (['salesSkills', 'communicationSkills'] as const).map((key) => {
      const now = skillAvg(recent, key);
      const before = skillAvg(earlier, key);
      return {
        key,
        rows: Array.from(now.entries()).map(([skill, vals]) => {
          const v = vals.reduce((a, b) => a + b, 0) / vals.length;
          const b = before.get(skill);
          const bv = b ? b.reduce((x, y) => x + y, 0) / b.length : null;
          return { skill, v, delta: bv == null ? null : v - bv };
        }),
      };
    });
    const focus = calls
      .slice(-5)
      .reverse()
      .flatMap((c) => (c.list[0]?.result.topPriorities || []).slice(0, 1).map((p) => ({ title: p.title, call: c.rec })));
    return { calls, skills, focus };
  }, [analyses, recs]);

  return (
    <main className="shell">
      <section className="hero">
        <div className="reveal">
          <h1 className="display" style={{ marginTop: 22 }}>
            The long view.
          </h1>
        </div>
        <p className="lede reveal d1">One call is noise. Five calls is a pattern. This page only shows patterns, so you can stop worrying about any single score.</p>
      </section>

      {error && <div className="alert error">{error}</div>}
      {!data && !error && <p className="faint">Loading…</p>}
      {data && data.calls.length === 0 && (
        <Bezel>
          <div className="empty">
            <div className="glyph-lg">
              <Icon name="chart" size={26} />
            </div>
            <h3 className="h3">Nothing here yet</h3>
            <p className="muted small" style={{ margin: '8px 0 24px' }}>Your trend appears after your first analyses.</p>
            <Link className="btn primary" href="/new">
              Analyse a call
            </Link>
          </div>
        </Bezel>
      )}
      {data && data.calls.length > 0 && (
        <>
          <Bezel>
            <div className="spread" style={{ marginBottom: 18 }}>
              <h3 className="h3">Overall score per call</h3>
              <div className="row tiny muted">
                <span className="row" style={{ gap: 6 }}>
                  <i style={{ width: 14, height: 1, background: 'rgba(255,255,255,0.4)' }} /> each call
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <i style={{ width: 14, height: 3, borderRadius: 3, background: 'linear-gradient(90deg,#5eead4,#a78bfa)' }} /> 3-call average, the line that matters
                </span>
              </div>
            </div>
            <Trend points={data.calls.filter((c) => c.score != null).map((c) => ({ label: c.rec.title, value: c.score!, href: `/r/${c.rec.id}` }))} />
          </Bezel>

          <div className="grid grid-2" style={{ marginTop: 20 }}>
            {data.skills.map((g, gi) => (
              <Bezel key={g.key} delay={(gi + 1) as 1 | 2}>
                <h3 className="h3">{g.key === 'salesSkills' ? 'Sales skills' : 'Communication skills'}</h3>
                <p className="tiny faint" style={{ margin: '4px 0 14px' }}>
                  Average of your last 5 calls{g.rows.some((r) => r.delta != null) ? ', vs the 5 before' : ''}
                </p>
                {g.rows.map((r) => (
                  <div className="skill" key={r.skill}>
                    <span className="small">{r.skill}</span>
                    <div className="bar">
                      <i style={{ width: `${r.v * 10}%` }} />
                    </div>
                    <b className="mono small" style={{ textAlign: 'right', fontWeight: 500 }}>
                      {r.v.toFixed(1)}
                    </b>
                    {r.delta != null && Math.abs(r.delta) >= 0.5 && (
                      <div className="c" style={{ color: r.delta > 0 ? 'var(--mint-2)' : 'var(--amber)' }}>
                        {r.delta > 0 ? '▲' : '▼'} {Math.abs(r.delta).toFixed(1)} vs before
                      </div>
                    )}
                  </div>
                ))}
              </Bezel>
            ))}
          </div>

          {data.focus.length > 0 && (
            <section className="section">
              <div className="section-head reveal">
                <div>
                  <h2 className="h1">
                    Your #1 priority, call by call
                  </h2>
                </div>
                <p className="muted small" style={{ maxWidth: 300 }}>If the same theme keeps showing up, that’s the one to practise.</p>
              </div>
              <Bezel core="tight">
                {data.focus.map((f, i) => (
                  <Link key={i} href={`/r/${f.call.id}`} className="call-row" style={{ gridTemplateColumns: '44px 1fr auto' }}>
                    <span className="glyph">
                      <Icon name="target" />
                    </span>
                    <div>
                      <div className="title">{f.title}</div>
                      <div className="tiny faint">
                        {f.call.title} · {f.call.callDate || fmtDate(f.call.createdAt)}
                      </div>
                    </div>
                    <Icon name="arrow" size={16} />
                  </Link>
                ))}
              </Bezel>
            </section>
          )}
        </>
      )}
    </main>
  );
}
