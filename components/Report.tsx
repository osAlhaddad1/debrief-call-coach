'use client';
import { useEffect, useMemo, useState } from 'react';
import ScoreRing from './ScoreRing';
import { Bezel, Cover, Eyebrow, Icon } from './ui';
import { computeMetrics } from '@/lib/metrics';
import { fmtDate, fmtTime, parseTime } from '@/lib/format';
import type { Analysis, Evidence, Segment, SkillScore, TechniqueCheck } from '@/lib/types';

/** Older reports were saved before quotes were shortened, so shorten at display time too. */
function displayQuote(q: string) {
  const words = q.trim().split(/\s+/);
  if (words.length <= 30) return q;
  const first = q.trim().match(/^.+?[.!?…](?=\s|$)/)?.[0];
  return first && first.split(/\s+/).length <= 30 ? first + ' …' : words.slice(0, 20).join(' ') + ' …';
}

function Quote({ e, onSeek }: { e?: Evidence; onSeek?: (t: number) => void }) {
  if (!e || (!e.quote && !e.time)) return null;
  const t = parseTime(e.time);
  const quote = e.quote ? displayQuote(e.quote) : '';
  return (
    <div className="quote">
      {t != null && (
        <button className="ts" onClick={() => onSeek?.(t)} title="Listen to this moment">
          <Icon name="play" size={10} /> {e.time}
        </button>
      )}
      <div>
        {e.speaker === 'them' && (
          <span
            className="chip"
            style={{ marginRight: 8, fontSize: 10.5, verticalAlign: 'middle' }}
            title="This line was said by the other person, not by you."
          >
            their line
          </span>
        )}
        {quote && <q>{quote}</q>}
        {e.quote && e.verified === false && (
          <span
            className="chip warn"
            style={{ marginLeft: 8, fontSize: 10.5, verticalAlign: 'middle' }}
            title="This exact wording wasn't found in the transcript, so the AI may have paraphrased. Check the moment before relying on it."
          >
            paraphrased?
          </span>
        )}
      </div>
    </div>
  );
}

/** Renders the AI's long-form text: "## " headings, "- " bullets, **bold**, and clickable [mm:ss] times. */
function Inline({ text, onSeek }: { text: string; onSeek?: (t: number) => void }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[?\b\d{1,2}:\d{2}(?::\d{2})?\b\]?)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**')) return <strong key={i}>{p.slice(2, -2)}</strong>;
        const t = /^\[?\d{1,2}:\d{2}(:\d{2})?\]?$/.test(p) ? parseTime(p) : null;
        if (t != null)
          return (
            <button key={i} className="ts" onClick={() => onSeek?.(t)}>
              <Icon name="play" size={9} /> {p.replace(/[[\]]/g, '')}
            </button>
          );
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

function Prose({ text, onSeek }: { text: string; onSeek?: (t: number) => void }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(<p key={blocks.length}><Inline text={para.join(' ')} onSeek={onSeek} /></p>);
    if (list.length)
      blocks.push(
        <ul key={blocks.length}>
          {list.map((x, i) => (
            <li key={i}><Inline text={x} onSeek={onSeek} /></li>
          ))}
        </ul>,
      );
    para = [];
    list = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) flush();
    else if (/^#{1,4}\s/.test(line)) {
      flush();
      blocks.push(<h3 key={blocks.length}>{line.replace(/^#+\s*/, '')}</h3>);
    } else if (/^[-*•]\s/.test(line)) {
      if (para.length) flush();
      list.push(line.replace(/^[-*•]\s*/, ''));
    } else {
      if (list.length) flush();
      para.push(line);
    }
  }
  flush();
  return <>{blocks}</>;
}

const VERDICT = {
  applied: { label: 'Applied', cls: 'good' },
  partly: { label: 'Partly', cls: 'warn' },
  missed: { label: 'Missed', cls: 'bad' },
  'n/a': { label: 'No chance', cls: '' },
} as const;

/** A book's techniques, one row each: verdict, what happened, the moment, and what to say instead. */
function Techniques({ list, onSeek }: { list: TechniqueCheck[]; onSeek?: (t: number) => void }) {
  const [showNA, setShowNA] = useState(false);
  const shown = list.filter((t) => t.verdict !== 'n/a');
  const na = list.filter((t) => t.verdict === 'n/a');
  const counts = (['applied', 'partly', 'missed'] as const).map((v) => [v, list.filter((t) => t.verdict === v).length] as const);
  return (
    <div className="techs">
      <div className="tech-counts">
        {counts.map(([v, n]) => (
          <span key={v} className={`chip ${VERDICT[v].cls}`}>
            {n} {VERDICT[v].label.toLowerCase()}
          </span>
        ))}
      </div>
      {shown.map((t, i) => (
        <div key={i} className="tech">
          <div className="tech-head">
            <span className={`chip ${VERDICT[t.verdict].cls}`}>{VERDICT[t.verdict].label}</span>
            <b>{t.name}</b>
          </div>
          {t.comment && <p className="small muted">{t.comment}</p>}
          <Quote e={t.evidence} onSeek={onSeek} />
          {t.tryInstead && t.verdict !== 'applied' && (
            <div className="say">
              <b>What the book would have you say</b>
              <span className="serif">{t.tryInstead}</span>
            </div>
          )}
        </div>
      ))}
      {na.length > 0 && (
        <div className="tech-na">
          <button className="linkish small faint" onClick={() => setShowNA(!showNA)}>
            {showNA ? 'Hide' : 'Show'} {na.length} technique{na.length > 1 ? 's' : ''} this call gave no chance to use
          </button>
          {showNA && (
            <ul className="clean small faint" style={{ marginTop: 8 }}>
              {na.map((t, i) => (
                <li key={i}>
                  <b>{t.name}</b>
                  {t.comment ? `: ${t.comment}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function tone(score: number | null, max = 10) {
  if (score == null) return 'var(--text-3)';
  const s = (score / max) * 10;
  return s >= 7 ? 'var(--mint-2)' : s >= 6 ? '#a3e635' : s >= 4 ? 'var(--amber)' : 'var(--rose)';
}

function Skills({ list }: { list: SkillScore[] }) {
  return (
    <div>
      {list.map((s) => (
        <div className="skill" key={s.skill}>
          <span className="small">{s.skill}</span>
          <div className="bar">
            <i style={{ width: `${(s.score || 0) * 10}%`, background: s.score == null ? 'transparent' : undefined }} />
          </div>
          <b className="mono small" style={{ textAlign: 'right', color: tone(s.score), fontWeight: 500 }}>
            {s.score ?? 'n/a'}
          </b>
          {s.comment && <div className="c">{s.comment}</div>}
        </div>
      ))}
    </div>
  );
}

const SEV = {
  critical: { label: 'Critical', cls: 'bad' },
  important: { label: 'Important', cls: 'warn' },
  minor: { label: 'Minor', cls: '' },
} as const;

export default function Report({
  analysis,
  segments,
  onSeek,
  onSaveNotes,
}: {
  analysis: Analysis;
  segments: Segment[];
  onSeek?: (t: number) => void;
  onSaveNotes?: (notes: string) => Promise<void>;
}) {
  const r = analysis.result;
  const [mode, setMode] = useState<'essentials' | 'full'>('essentials');
  const [notes, setNotes] = useState(analysis.notes || '');
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const metrics = useMemo(() => computeMetrics(segments), [segments]);

  useEffect(() => {
    const m = localStorage.getItem('reportMode');
    if (m === 'full' || m === 'essentials') setMode(m);
  }, []);
  useEffect(() => setNotes(analysis.notes || ''), [analysis.id]);

  const setM = (m: 'essentials' | 'full') => {
    setMode(m);
    localStorage.setItem('reportMode', m);
  };
  const full = mode === 'full';
  const crit = r.mistakes.filter((m) => m.severity === 'critical');
  const imp = r.mistakes.filter((m) => m.severity === 'important');
  const minor = r.mistakes.filter((m) => m.severity === 'minor');
  const shownMistakes = full ? [...crit, ...imp] : [...crit, ...imp].slice(0, 3);
  const shownStrengths = full ? r.strengths : r.strengths.slice(0, 3);

  async function saveNotes() {
    if (!onSaveNotes) return;
    setSaved('saving');
    await onSaveNotes(notes);
    setSaved('saved');
    setTimeout(() => setSaved('idle'), 2000);
  }

  return (
    <div key={analysis.id}>
      {/* ---------- hero bento ---------- */}
      <div className="bento">
        <Bezel className="span-5" coreStyle={{ display: 'grid', placeItems: 'center', gap: 22, padding: '40px 30px' }}>
          <ScoreRing score={r.overallScore} />
          <div className="row" style={{ justifyContent: 'center' }}>
            <span className={`chip ${r.confidence === 'low' ? 'warn' : ''}`}>confidence · {r.confidence}</span>
            {r.callType && <span className="chip">{r.callType}</span>}
          </div>
        </Bezel>

        <Bezel className="span-7" delay={1} coreStyle={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div className="spread">
            <div className="cover-stack">
              {analysis.books.map((b) => (
                <Cover key={b.id} bookId={b.custom ? undefined : b.id} title={b.title} author={b.author} size="sm" />
              ))}
            </div>
            <div className="seg no-print">
              <button className={!full ? 'on' : ''} onClick={() => setM('essentials')}>
                Essentials
              </button>
              <button className={full ? 'on' : ''} onClick={() => setM('full')}>
                Full report
              </button>
            </div>
          </div>
          <p style={{ fontSize: 19, lineHeight: 1.5, letterSpacing: '-0.015em' }}>{r.summary}</p>
          <div className="grid grid-2" style={{ gap: 14 }}>
            {r.outcome && (
              <div>
                <div className="tiny faint" style={{ textTransform: 'uppercase', letterSpacing: '0.16em', marginBottom: 6 }}>Outcome</div>
                <p className="small muted">{r.outcome}</p>
              </div>
            )}
            {r.scoreRationale && (
              <div>
                <div className="tiny faint" style={{ textTransform: 'uppercase', letterSpacing: '0.16em', marginBottom: 6 }}>Why this score</div>
                <p className="small muted">{r.scoreRationale}</p>
              </div>
            )}
          </div>
          <div className="tiny faint" style={{ marginTop: 'auto' }}>
            {analysis.books.map((b) => b.title).join(' · ')} — {fmtDate(analysis.createdAt)} · <span className="mono">{analysis.model}</span>
            {analysis.cost ? <> · <span className="mono">${analysis.cost < 0.01 ? analysis.cost.toFixed(4) : analysis.cost.toFixed(2)}</span></> : null}
            {r.confidenceNote ? ` · ${r.confidenceNote}` : ''}
            {analysis.focus ? ` · Focus: ${analysis.focus}` : ''}
          </div>
        </Bezel>
      </div>

      {/* ---------- strengths & mistakes ---------- */}
      <section className="section">
        <div className="bento">
          <Bezel className="span-5">
            <div className="spread" style={{ marginBottom: 22 }}>
              <div>
                <h2 className="h2" style={{ marginTop: 12 }}>What worked</h2>
              </div>
              <span className="chip good">{r.strengths.length}</span>
            </div>
            {shownStrengths.map((s, i) => (
              <div className="item" key={i}>
                <h4 className="h4">{s.title}</h4>
                <p>{s.detail}</p>
                <Quote e={s.evidence} onSeek={onSeek} />
                {s.principle && (
                  <div className="principle">
                    <Icon name="book" size={13} /> {s.principle}
                  </div>
                )}
              </div>
            ))}
            {!full && r.strengths.length > 3 && <p className="tiny faint" style={{ marginTop: 16 }}>+{r.strengths.length - 3} more in the full report</p>}
          </Bezel>

          <Bezel className="span-7" delay={1}>
            <div className="spread" style={{ marginBottom: 22 }}>
              <div>
                <h2 className="h2" style={{ marginTop: 12 }}>What to change</h2>
              </div>
              <div className="row">
                {crit.length > 0 && <span className="chip bad">{crit.length} critical</span>}
                {imp.length > 0 && <span className="chip warn">{imp.length} important</span>}
              </div>
            </div>
            {shownMistakes.length === 0 && <p className="muted small">No critical or important mistakes found.</p>}
            {shownMistakes.map((m, i) => (
              <div className="item" key={i}>
                <div className="head">
                  <h4 className="h4">{m.title}</h4>
                  <span className={`chip ${SEV[m.severity].cls}`}>{SEV[m.severity].label}</span>
                </div>
                <p>{m.detail}</p>
                <Quote e={m.evidence} onSeek={onSeek} />
                {m.betterAlternative && (
                  <div className="better">
                    <b>Better</b>
                    {m.betterAlternative}
                  </div>
                )}
                {m.principle && (
                  <div className="principle">
                    <Icon name="book" size={13} /> {m.principle}
                  </div>
                )}
              </div>
            ))}
            {!full && crit.length + imp.length > 3 && (
              <p className="tiny faint" style={{ marginTop: 16 }}>+{crit.length + imp.length - 3} more in the full report</p>
            )}
            {minor.length > 0 && (
              <details className="more" style={{ marginTop: 20 }}>
                <summary>
                  {minor.length} minor polish point{minor.length > 1 ? 's' : ''}, safe to ignore for now
                </summary>
                {minor.map((m, i) => (
                  <div className="item" key={i}>
                    <h4 className="h4" style={{ color: 'var(--text-2)' }}>{m.title}</h4>
                    <p>{m.detail}</p>
                    <Quote e={m.evidence} onSeek={onSeek} />
                    {m.betterAlternative && (
                      <div className="better">
                        <b>Better</b>
                        {m.betterAlternative}
                      </div>
                    )}
                  </div>
                ))}
              </details>
            )}
          </Bezel>
        </div>

        {(r.letGo.length > 0 || r.notAssessable.length > 0) && (
          <div className="grid grid-2" style={{ marginTop: 20 }}>
            {r.letGo.length > 0 && (
              <Bezel className="calm">
                <h3 className="h2" style={{ marginTop: 14 }}>
                  Don’t overthink these
                </h3>
                <p className="small faint" style={{ marginTop: 6 }}>They’re fine, or too small to matter.</p>
                <ul className="clean good">
                  {r.letGo.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Bezel>
            )}
            {r.notAssessable.length > 0 && (
              <Bezel delay={1}>
                <h3 className="h2" style={{ marginTop: 14 }}>What this call can’t tell you</h3>
                <p className="small faint" style={{ marginTop: 6 }}>No evidence either way. Not a weakness.</p>
                <ul className="clean">
                  {r.notAssessable.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </Bezel>
            )}
          </div>
        )}
      </section>

      {full && (
        <>
          {/* ---------- skills ---------- */}
          <section className="section">
            <div className="section-head reveal">
              <div>
                <h2 className="h1">Skill by skill</h2>
              </div>
              <p className="muted small" style={{ maxWidth: 320 }}>1–10. 6 is solid, 7–8 is strong. n/a means it didn’t come up in this call.</p>
            </div>
            <div className="grid grid-2">
              <Bezel>
                <h3 className="h3" style={{ marginBottom: 10 }}>Sales</h3>
                <Skills list={r.salesSkills} />
              </Bezel>
              <Bezel delay={1}>
                <h3 className="h3" style={{ marginBottom: 10 }}>Communication</h3>
                <Skills list={r.communicationSkills} />
              </Bezel>
            </div>
          </section>

          {/* ---------- books ---------- */}
          <section className="section">
            <div className="section-head reveal">
              <div>
                <h2 className="h1">
                  Through each book
                </h2>
              </div>
            </div>
            <div className="stack">
              {r.books.map((b, i) => {
                const ref = analysis.books.find((x) => x.id === b.bookId);
                return (
                  <Bezel key={b.bookId} delay={((i % 3) + 1) as 1 | 2 | 3}>
                    <div className="lens">
                      <Cover bookId={ref?.custom ? undefined : b.bookId} title={b.title} author={ref?.author} size="lg" />
                      <div>
                        <div className="spread">
                          <div>
                            <h3 className="h2">{b.title}</h3>
                            <p className="small faint" style={{ marginTop: 4 }}>{ref?.author}</p>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div className="mono" style={{ fontSize: 34, letterSpacing: '-0.04em', color: tone(b.alignmentScore, 100) }}>
                              {b.alignmentScore ?? 'n/a'}
                            </div>
                            <div className="tiny faint" style={{ textTransform: 'uppercase', letterSpacing: '0.16em' }}>alignment</div>
                          </div>
                        </div>
                        {b.verdict && <p className="muted" style={{ marginTop: 14 }}>{b.verdict}</p>}
                        {b.techniques && b.techniques.length > 0 ? (
                          <Techniques list={b.techniques} onSeek={onSeek} />
                        ) : (
                          <div className="grid grid-2" style={{ marginTop: 18 }}>
                            <div>
                              <span className="chip good">Applied well</span>
                              <ul className="clean good">{b.appliedWell.map((x, j) => <li key={j}>{x}</li>)}</ul>
                            </div>
                            <div>
                              <span className="chip warn">Missed</span>
                              <ul className="clean warn">{b.missed.map((x, j) => <li key={j}>{x}</li>)}</ul>
                            </div>
                          </div>
                        )}
                        {b.keyLesson && (
                          <div className="say">
                            <b>Key lesson for your next call</b>
                            <span className="serif">{b.keyLesson}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Bezel>
                );
              })}
            </div>
          </section>

          {/* ---------- moments ---------- */}
          {r.moments.length > 0 && (
            <section className="section">
              <div className="section-head reveal">
                <div>
                  <h2 className="h1">Key moments</h2>
                </div>
                <p className="muted small">Click a time to listen.</p>
              </div>
              <Bezel>
                <div className="timeline">
                  {r.moments.map((m, i) => {
                    const t = parseTime(m.time);
                    return (
                      <div className={`m ${m.type}`} key={i}>
                        {t != null && (
                          <button className="ts" onClick={() => onSeek?.(t)}>
                            <Icon name="play" size={10} /> {m.time}
                          </button>
                        )}
                        <span>{m.label}</span>
                      </div>
                    );
                  })}
                </div>
              </Bezel>
            </section>
          )}
        </>
      )}

      {/* ---------- objective numbers ---------- */}
      <section className="section">
        <div className="section-head reveal">
          <div>
            <h2 className="h1">The numbers</h2>
          </div>
          <p className="muted small" style={{ maxWidth: 300 }}>Calculated directly from the transcript. No AI involved.</p>
        </div>
        {!metrics.labeled ? (
          <div className="alert info">Label who is speaking in the transcript (YOU / THEM) to see talk ratio, questions and pace.</div>
        ) : (
          <div className="bento">
            <Bezel className="span-6 metric">
              <span>Talk ratio</span>
              <b>
                {metrics.youTalkPct}
                <small>% you</small> · {metrics.themTalkPct}
                <small>% them</small>
              </b>
              <div className="ratio">
                <i style={{ width: `${metrics.youTalkPct}%`, background: 'var(--mint)' }} />
                <i style={{ width: `${metrics.themTalkPct}%`, background: 'var(--violet)' }} />
              </div>
              <div className="hint">For discovery calls, aim for you at around 40–50%.</div>
            </Bezel>
            <Bezel className="span-3 metric" delay={1}>
              <span>Your questions</span>
              <b>{metrics.youQuestions}</b>
              <div className="hint">They asked {metrics.themQuestions}.</div>
            </Bezel>
            <Bezel className="span-3 metric" delay={2}>
              <span>Longest monologue</span>
              <b className="mono" style={{ letterSpacing: '-0.03em' }}>{fmtTime(metrics.longestMonologueSec)}</b>
              <div className="hint">Over ~1:30 risks losing them.</div>
            </Bezel>
            <Bezel className="span-4 metric" delay={1}>
              <span>Your pace</span>
              <b>
                {metrics.youWpm ?? '—'}
                <small>wpm</small>
              </b>
              <div className="hint">Conversational range is about 130–170.</div>
            </Bezel>
            <Bezel className="span-4 metric" delay={2}>
              <span>Filler phrases</span>
              <b>
                {metrics.fillersPerMin ?? '—'}
                <small>/ min</small>
              </b>
              <div className="hint">
                {metrics.fillerTop.length ? metrics.fillerTop.map((f) => `“${f.word}” ×${f.count}`).join(', ') + '. ' : ''}Transcription drops many “ums”, so treat this as a minimum.
              </div>
            </Bezel>
            <Bezel className="span-4 metric" delay={3}>
              <span>Speaker switches</span>
              <b>{metrics.turns}</b>
              <div className="hint">More switches means more real dialogue.</div>
            </Bezel>
          </div>
        )}
      </section>

      {/* ---------- in-depth written analysis ---------- */}
      {r.deepAnalysis && (
        <section className="section">
          <div className="section-head reveal">
            <h2 className="h1">In-depth analysis</h2>
            <p className="muted small" style={{ maxWidth: 300 }}>The coach’s full write-up of the call, start to finish.</p>
          </div>
          <article className="prose reveal">
            <Prose text={r.deepAnalysis} onSeek={onSeek} />
          </article>
        </section>
      )}

      {/* ---------- notes ---------- */}
      {onSaveNotes && (
        <section className="section no-print">
          <div className="section-head reveal">
            <div>
              <h2 className="h2">Your reflections</h2>
            </div>
          </div>
          <Bezel>
            <textarea
              className="input"
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What will you try on the next call? Do you agree with the feedback?"
            />
            <div className="row" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
              <span className="tiny faint">{saved === 'saving' ? 'Saving…' : saved === 'saved' ? 'Saved ✓' : ''}</span>
              <button className="btn sm" onClick={saveNotes} disabled={notes === (analysis.notes || '')}>
                Save notes
              </button>
            </div>
          </Bezel>
        </section>
      )}

      <p className="footnote">
        AI feedback is a second opinion, not a verdict. Scores can move ±5 between runs, so look for patterns across calls, not single numbers.
      </p>
    </div>
  );
}
