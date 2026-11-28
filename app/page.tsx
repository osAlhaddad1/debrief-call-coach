'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import SetupNotice, { useConfig } from '@/components/SetupNotice';
import { Icon } from '@/components/ui';
import { api } from '@/lib/client';
import { fmtDate, fmtDuration, scoreTone } from '@/lib/format';
import type { RecordingMeta } from '@/lib/types';

export default function Home() {
  const cfg = useConfig();
  const [recs, setRecs] = useState<RecordingMeta[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    api<RecordingMeta[]>('/api/recordings').then(setRecs).catch((e) => setError(e.message));
  }, []);

  const shown = (recs || []).filter((r) => !q || (r.title + ' ' + (r.context?.otherParty || '')).toLowerCase().includes(q.toLowerCase()));

  return (
    <main className="shell narrow">
      <SetupNotice cfg={cfg} />

      <div className="spread" style={{ alignItems: 'flex-end', marginBottom: 40 }}>
        <h1 className="h1">Your calls</h1>
        <Link href="/new" className="btn primary">
          <Icon name="plus" size={16} /> Analyse a call
        </Link>
      </div>

      {recs && recs.length > 5 && (
        <input className="input" style={{ marginBottom: 20 }} placeholder="Search calls…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}

      {error && <div className="alert error">{error}</div>}
      {!recs && !error && <p className="faint">Loading…</p>}

      {recs && recs.length === 0 && (
        <div style={{ padding: '60px 0', textAlign: 'center' }}>
          <p className="muted">No calls yet.</p>
          <Link href="/new" className="btn" style={{ marginTop: 16 }}>
            Analyse your first call
          </Link>
        </div>
      )}

      <div className="list">
        {shown.map((r) => (
          <Link key={r.id} href={`/r/${r.id}`} className="list-row">
            <div style={{ minWidth: 0 }}>
              <div className="title">{r.title}</div>
              <div className="tiny faint" style={{ marginTop: 2 }}>
                {r.callDate || fmtDate(r.createdAt)} · {fmtDuration(r.duration)}
                {r.context?.otherParty ? ` · ${r.context.otherParty}` : ''}
                {r.analysisCount ? ` · ${r.analysisCount} report${r.analysisCount === 1 ? '' : 's'}` : ''}
              </div>
            </div>
            <span className={`score-pill ${scoreTone(r.lastScore)}`}>{r.lastScore ?? '—'}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
