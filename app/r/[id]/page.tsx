'use client';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import BookPicker, { BookSelection } from '@/components/BookPicker';
import ContextFields from '@/components/ContextFields';
import Report from '@/components/Report';
import Transcript from '@/components/Transcript';
import { Bezel, Cover, Eyebrow, Icon, NubButton } from '@/components/ui';
import { api, detectSpeakers } from '@/lib/client';
import { fmtDate, fmtDuration, fmtTime, scoreTone } from '@/lib/format';
import type { Analysis, Recording, Speaker } from '@/lib/types';

const BARS = Array.from({ length: 90 }, (_, i) => 0.25 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.31)) * 0.75);

function Player({ src, audio, time, duration, onTime }: { src: string; audio: React.RefObject<HTMLAudioElement | null>; time: number; duration: number; onTime: (t: number) => void }) {
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(duration);
  const pct = dur ? time / dur : 0;
  function toggle() {
    const a = audio.current;
    if (!a) return;
    a.paused ? a.play().catch(() => {}) : a.pause();
  }
  function scrub(e: React.MouseEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const t = ((e.clientX - box.left) / box.width) * (dur || 0);
    if (audio.current) audio.current.currentTime = t;
    onTime(t);
  }
  return (
    <div className="player bezel no-print">
      <div className="core">
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0 && setDur(e.currentTarget.duration)}
          onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
        />
        <button className="play-btn" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          <Icon name={playing ? 'pause' : 'play'} size={16} stroke={2} />
        </button>
        <div className="scrub" onClick={scrub}>
          {BARS.map((h, i) => (
            <i key={i} className={i / BARS.length < pct ? 'past' : ''} style={{ height: `${h * 100}%` }} />
          ))}
        </div>
        <span className="mono tiny muted" style={{ minWidth: 92, textAlign: 'right' }}>
          {fmtTime(time)} / {fmtTime(dur)}
        </span>
      </div>
    </div>
  );
}

function RecordingView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const [rec, setRec] = useState<Recording | null>(null);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [sel, setSel] = useState<string | null>(search.get('a'));
  const [error, setError] = useState('');
  const [time, setTime] = useState(0);
  const [showNew, setShowNew] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const audio = useRef<HTMLAudioElement>(null);

  const load = useCallback(async () => {
    try {
      const [r, a] = await Promise.all([api<Recording>(`/api/recordings/${id}`), api<Analysis[]>(`/api/analyses?recordingId=${id}`)]);
      setRec(r);
      setAnalyses(a);
      setSel((s) => (s && a.some((x) => x.id === s) ? s : a[0]?.id || null));
      if (!a.length) setShowNew(true);
    } catch (e: any) {
      setError(e.message);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const seek = (t: number) => {
    if (audio.current) {
      audio.current.currentTime = t;
      audio.current.play().catch(() => {});
    } else setShowTranscript(true);
    setTime(t);
  };

  function changeSpeaker(i: number, s: Speaker) {
    if (!rec) return;
    setRec({ ...rec, segments: rec.segments.map((x, j) => (j === i ? { ...x, speaker: s } : x)) });
    setDirty(true);
  }
  function swapAll() {
    if (!rec) return;
    const flip: Record<Speaker, Speaker> = { you: 'them', them: 'you', '?': '?' };
    setRec({ ...rec, segments: rec.segments.map((x) => ({ ...x, speaker: flip[x.speaker] })) });
    setDirty(true);
  }
  async function saveSpeakers() {
    if (!rec) return;
    setBusy('speakers');
    await api(`/api/recordings/${id}`, { method: 'PATCH', body: { segments: rec.segments } });
    setDirty(false);
    setBusy('');
  }
  async function redetect() {
    setBusy('detect');
    try {
      const segments = await detectSpeakers(id);
      setRec((p) => (p ? { ...p, segments } : p));
      setDirty(false);
    } catch (e: any) {
      alert(e.message);
    }
    setBusy('');
  }
  async function saveMeta(patch: Partial<Recording>) {
    await api(`/api/recordings/${id}`, { method: 'PATCH', body: patch });
    setRec((p) => (p ? { ...p, ...patch } : p));
  }
  async function removeRecording() {
    if (!confirm('Delete this call, its audio and all its reports? This cannot be undone.')) return;
    await api(`/api/recordings/${id}`, { method: 'DELETE' });
    router.push('/');
  }
  async function removeAnalysis(aid: string) {
    const a = analyses.find((x) => x.id === aid);
    const name = a ? `“${a.books.map((b) => b.title.split(/[:(]/)[0].trim()).join(' + ')}” from ${fmtDate(a.createdAt)}` : 'this report';
    if (!confirm(`Delete the report ${name}? The call and its transcript stay. This cannot be undone.`)) return;
    try {
      await api(`/api/analyses/${aid}`, { method: 'DELETE' });
      if (sel === aid) setSel(null);
      load();
    } catch (e: any) {
      alert(`Could not delete the report: ${e.message}`);
    }
  }

  if (error)
    return (
      <main className="shell">
        <div className="alert error">{error}</div>
      </main>
    );
  if (!rec)
    return (
      <main className="shell">
        <p className="faint">Loading…</p>
      </main>
    );

  const current = analyses.find((a) => a.id === sel);
  const usedIds = Array.from(new Set(analyses.flatMap((a) => a.books.map((b) => b.id))));

  return (
    <main className="shell">
      <header className="reveal" style={{ marginBottom: 48 }}>
        <div className="row" style={{ marginBottom: 20 }}>
          <span className="chip">{rec.callDate || fmtDate(rec.createdAt)}</span>
          <span className="chip">{fmtDuration(rec.duration)}</span>
          {rec.context?.callType && <span className="chip">{rec.context.callType}</span>}
          {rec.context?.otherParty && <span className="chip">with {rec.context.otherParty}</span>}
        </div>
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: 280 }}>
            <h1
              className="h1"
              contentEditable
              suppressContentEditableWarning
              onBlur={(e) => {
                const t = e.currentTarget.textContent?.trim();
                if (t && t !== rec.title) saveMeta({ title: t });
              }}
              style={{ outline: 'none' }}
              title="Click to rename"
            >
              {rec.title}
            </h1>
            {rec.context?.goal && (
              <p className="lede" style={{ marginTop: 12 }}>
                <span className="faint">Goal: </span>
                {rec.context.goal}
              </p>
            )}
          </div>
          <div className="row no-print">
            <button className="btn" onClick={() => setEditing(true)}>
              <Icon name="edit" size={15} /> Context
            </button>
            <NubButton onClick={() => setShowNew(true)} icon="plus">
              Analyse with other books
            </NubButton>
          </div>
        </div>
      </header>

      {rec.audioUrl && <Player src={rec.audioUrl} audio={audio} time={time} duration={rec.duration} onTime={setTime} />}

      {analyses.length > 0 && (
        <div className="reveal no-print" style={{ marginBottom: 28 }}>
          <div className="tabs">
            {analyses.map((a) => (
              <div key={a.id} className="tab-wrap">
              <button className={`tab ${a.id === sel ? 'on' : ''}`} onClick={() => setSel(a.id)}>
                <span className="cover-stack">
                  {a.books.slice(0, 3).map((b) => (
                    <Cover key={b.id} bookId={b.custom ? undefined : b.id} title={b.title} author={b.author} size="sm" />
                  ))}
                </span>
                <span>
                  <span className="tt" style={{ display: 'block' }}>{a.books.map((b) => b.title.split(/[:(]/)[0].trim()).join(' + ')}</span>
                  <span className="tiny faint">{fmtDate(a.createdAt)}</span>
                </span>
                <span className={`score-pill ${scoreTone(a.result.overallScore)}`} style={{ minWidth: 0, padding: '4px 10px' }}>
                  {a.result.overallScore ?? '—'}
                </span>
              </button>
              <button className="tab-del" title="Delete this report" aria-label="Delete this report" onClick={() => removeAnalysis(a.id)}>
                <Icon name="trash" size={13} />
              </button>
              </div>
            ))}
          </div>
          {analyses.length > 1 && (
            <p className="tiny faint" style={{ marginTop: 12 }}>
              Each book weighs different things, so scores across lenses aren’t directly comparable. Look at where they agree.
            </p>
          )}
        </div>
      )}

      {current ? (
        <>
          <Report
            analysis={current}
            segments={rec.segments}
            onSeek={seek}
            onSaveNotes={async (notes) => {
              const a = await api<Analysis>(`/api/analyses/${current.id}`, { method: 'PATCH', body: { notes } });
              setAnalyses((list) => list.map((x) => (x.id === a.id ? a : x)));
            }}
          />
          <div className="row no-print" style={{ justifyContent: 'center', marginTop: 20 }}>
            <button className="btn ghost sm" onClick={() => window.print()}>
              <Icon name="print" size={14} /> Print / save as PDF
            </button>
            <button className="btn ghost sm danger" onClick={() => removeAnalysis(current.id)}>
              <Icon name="trash" size={14} /> Delete this report
            </button>
          </div>
        </>
      ) : (
        <Bezel>
          <div className="empty">
            <div className="glyph-lg">
              <Icon name="book" size={26} />
            </div>
            <h3 className="h3">No report yet for this call</h3>
            <p className="muted small" style={{ margin: '8px 0 24px' }}>Choose one or more books to analyse it.</p>
            <button className="btn primary" onClick={() => setShowNew(true)}>
              Choose books
            </button>
          </div>
        </Bezel>
      )}

      {/* ---------- transcript ---------- */}
      <section className="section no-print">
        <div className="section-head reveal">
          <div>
            <h2 className="h2">Transcript</h2>
          </div>
          <button className="btn" onClick={() => setShowTranscript((s) => !s)}>
            {showTranscript ? 'Hide transcript' : `Show transcript · ${rec.segments.length} lines`}
          </button>
        </div>
        {showTranscript && (
          <Bezel reveal={false}>
            <div className="spread" style={{ marginBottom: 18 }}>
              <p className="small muted" style={{ maxWidth: 440 }}>Click YOU / THEM on any line to change who is speaking.</p>
              <div className="row">
                <button className="btn sm" onClick={swapAll}>
                  Swap all
                </button>
                <button className="btn sm" onClick={redetect} disabled={!!busy}>
                  {busy === 'detect' ? 'Detecting…' : 'Re-detect speakers'}
                </button>
                <button className="btn sm primary" onClick={saveSpeakers} disabled={!dirty || !!busy}>
                  {busy === 'speakers' ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
                </button>
              </div>
            </div>
            <Transcript segments={rec.segments} currentTime={time} onSeek={seek} onChangeSpeaker={changeSpeaker} />
          </Bezel>
        )}
      </section>

      <div className="row no-print" style={{ justifyContent: 'center', marginTop: 64 }}>
        <button className="btn ghost sm danger" onClick={removeRecording}>
          <Icon name="trash" size={14} /> Delete this call
        </button>
      </div>

      {showNew && (
        <NewAnalysisModal
          recordingId={id}
          usedIds={usedIds}
          canClose={analyses.length > 0}
          onClose={() => setShowNew(false)}
          onDone={(a) => {
            setShowNew(false);
            setAnalyses((list) => [a, ...list]);
            setSel(a.id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {editing && (
        <EditContextModal
          rec={rec}
          onClose={() => setEditing(false)}
          onSave={async (context, callDate) => {
            await saveMeta({ context, callDate });
            setEditing(false);
          }}
        />
      )}
    </main>
  );
}

function NewAnalysisModal({
  recordingId,
  usedIds,
  canClose,
  onClose,
  onDone,
}: {
  recordingId: string;
  usedIds: string[];
  canClose: boolean;
  onClose: () => void;
  onDone: (a: Analysis) => void;
}) {
  const [books, setBooks] = useState<BookSelection>({ bookIds: [], customBooks: [] });
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function run() {
    setBusy(true);
    setSecs(0);
    setError('');
    try {
      onDone(await api<Analysis>('/api/analyze', { body: { recordingId, ...books, focus } }));
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="overlay" onClick={() => !busy && canClose && onClose()}>
      <div className="modal bezel" onClick={(e) => e.stopPropagation()}>
        <div className="core">
          <div className="spread" style={{ marginBottom: 28 }}>
            <div>
              <h2 className="h1" style={{ marginTop: 14 }}>
                Analyse with {usedIds.length ? 'other' : 'your'} books
              </h2>
            </div>
            {canClose && !busy && (
              <button className="btn ghost" onClick={onClose} aria-label="Close" style={{ padding: 10 }}>
                <Icon name="x" size={18} />
              </button>
            )}
          </div>
          {busy ? (
            <div style={{ padding: '60px 0', textAlign: 'center' }}>
              <span className="dot run" style={{ display: 'inline-block', width: 44, height: 44 }} />
              <p className="h3" style={{ marginTop: 22 }}>
                Reading the call through your books… <span className="mono faint">{secs}s</span>
              </p>
              <p className="small faint" style={{ marginTop: 6 }}>Usually takes 30–120 seconds.</p>
            </div>
          ) : (
            <>
              <BookPicker value={books} onChange={setBooks} usedIds={usedIds} />
              <label className="field" style={{ marginTop: 24 }}>
                <span>Specific focus (optional)</span>
                <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. Did I talk too much in the first 5 minutes?" />
              </label>
              {error && (
                <div className="alert error" style={{ marginTop: 16 }}>
                  {error}
                </div>
              )}
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 28 }}>
                <NubButton disabled={!books.bookIds.length && !books.customBooks.length} onClick={run} icon="spark">
                  {error ? 'Try again' : 'Run analysis'}
                </NubButton>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function EditContextModal({
  rec,
  onClose,
  onSave,
}: {
  rec: Recording;
  onClose: () => void;
  onSave: (c: Recording['context'], callDate?: string) => Promise<void>;
}) {
  const [ctx, setCtx] = useState(rec.context || {});
  const [date, setDate] = useState(rec.callDate || '');
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal bezel" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
        <div className="core">
          <h2 className="h2" style={{ margin: '14px 0 26px' }}>Call context</h2>
          <label className="field" style={{ marginBottom: 18, maxWidth: 240 }}>
            <span>Date</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <ContextFields value={ctx} onChange={setCtx} />
          <p className="tiny faint" style={{ marginTop: 14 }}>Changes apply to new analyses. Existing reports stay as they are.</p>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 24 }}>
            <button className="btn ghost" onClick={onClose}>
              Cancel
            </button>
            <NubButton onClick={() => onSave(ctx, date)} icon="check">
              Save
            </NubButton>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <RecordingView />
    </Suspense>
  );
}
