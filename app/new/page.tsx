'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import BookPicker, { BookSelection } from '@/components/BookPicker';
import ContextFields from '@/components/ContextFields';
import SetupNotice, { useConfig } from '@/components/SetupNotice';
import { Bezel, Eyebrow, Icon, NubButton } from '@/components/ui';
import { api, audioDuration, detectSpeakers, parsePastedTranscript, transcribeFile, uploadAudio, type TranscribeCache } from '@/lib/client';
import { fmtDuration } from '@/lib/format';
import type { Analysis, CallContext, Recording, Segment, Settings } from '@/lib/types';

type StepKey = 'upload' | 'transcribe' | 'save' | 'speakers' | 'analyze';
type StepState = { status: 'idle' | 'run' | 'ok' | 'err' | 'skip'; detail?: string; pct?: number };

const LANGS = [
  ['auto', 'Detect automatically'],
  ['en', 'English'],
  ['ar', 'Arabic'],
  ['nl', 'Dutch'],
  ['de', 'German'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['it', 'Italian'],
  ['pt', 'Portuguese'],
  ['tr', 'Turkish'],
];

export default function NewAnalysis() {
  const router = useRouter();
  const cfg = useConfig();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mode, setMode] = useState<'audio' | 'text'>('audio');
  const [file, setFile] = useState<File | null>(null);
  const [fileDur, setFileDur] = useState(0);
  const [pasted, setPasted] = useState('');
  const [over, setOver] = useState(false);
  const [title, setTitle] = useState('');
  const [callDate, setCallDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ctx, setCtx] = useState<CallContext>({});
  const [lang, setLang] = useState('auto');
  const [books, setBooks] = useState<BookSelection>({ bookIds: [], customBooks: [] });
  const [focus, setFocus] = useState('');
  const [steps, setSteps] = useState<Record<StepKey, StepState>>({
    upload: { status: 'idle' },
    transcribe: { status: 'idle' },
    save: { status: 'idle' },
    speakers: { status: 'idle' },
    analyze: { status: 'idle' },
  });
  const [failed, setFailed] = useState('');
  const work = useRef<{ voiceFailed?: boolean; pieces?: TranscribeCache; speakersFrom?: number; id?: string; audioUrl?: string | null; segments?: Segment[]; duration?: number; saved?: boolean; labeled?: boolean }>({});
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ settings: Settings }>('/api/settings')
      .then(({ settings }) => {
        setCtx((c) => ({ ...settings.profile, ...c }));
        setLang(settings.transcriptionLanguage || 'auto');
      })
      .catch(() => {});
  }, []);

  async function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '));
    setFileDur(await audioDuration(f));
  }

  const fmtWait = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} min` : `${sec} s`);
  const set = (k: StepKey, s: StepState) => setSteps((p) => ({ ...p, [k]: s }));
  const ready1 = mode === 'audio' ? !!file : pasted.trim().length > 40;
  const ready2 = books.bookIds.length + books.customBooks.length > 0;

  async function run() {
    setStep(3);
    setFailed('');
    const w = work.current;
    let current: StepKey = 'upload';
    try {
      w.id = w.id || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

      if (mode === 'audio' && file && cfg?.blob && !w.segments && !w.voiceFailed) {
        // Preferred path: store the audio, then Deepgram Nova-3 (via OpenRouter) fetches it and
        // transcribes it in one go, recognising the speakers by their voices.
        if (w.audioUrl === undefined) {
          set('upload', { status: 'run', pct: 0 });
          try {
            w.audioUrl = await uploadAudio(file, w.id, true, (pct) => set('upload', { status: 'run', pct }));
            set('upload', { status: 'ok' });
          } catch (e: any) {
            w.audioUrl = null;
            set('upload', { status: 'err', detail: `Audio not saved (${e.message}). Analysis continues without playback.` });
          }
        }
        if (w.audioUrl) {
          current = 'transcribe';
          const t0 = Date.now();
          const tick = () =>
            set('transcribe', { status: 'run', detail: `Transcribing and recognising the voices… ${fmtWait(Math.round((Date.now() - t0) / 1000))}` });
          tick();
          const timer = setInterval(tick, 1000);
          try {
            const r = await api<{ segments: Segment[]; duration: number }>('/api/transcribe-url', { body: { url: w.audioUrl, language: lang } });
            w.segments = r.segments.map((s) => ({ ...s, speaker: '?' as const }));
            w.duration = fileDur || r.duration;
            set('transcribe', { status: 'ok', detail: `${r.segments.length} lines · ${fmtDuration(w.duration)}` });
          } catch {
            w.voiceFailed = true; // fall back to Whisper below
          } finally {
            clearInterval(timer);
          }
        }
      }

      if (mode === 'audio' && file && !w.segments) {
        // Fallback path: upload + Whisper transcription in the browser, in parallel.
        const tasks: Promise<void>[] = [];
        if (w.audioUrl === undefined) {
          set('upload', { status: 'run', pct: 0 });
          tasks.push(
            uploadAudio(file, w.id, !!cfg?.blob, (pct) => set('upload', { status: 'run', pct }))
              .then((url) => {
                w.audioUrl = url;
                set('upload', { status: 'ok' });
              })
              .catch((e) => {
                // Not fatal: analysis still works without stored audio.
                w.audioUrl = null;
                set('upload', { status: 'err', detail: `Audio not saved (${e.message}). Analysis continues without playback.` });
              }),
          );
        }
        if (!w.segments) {
          current = 'transcribe';
          set('transcribe', { status: 'run', detail: 'Preparing audio…' });
          w.pieces = w.pieces || {};
          let prog = { d: 0, t: 1 };
          const partLabel = () => (prog.t > 1 ? `Part ${Math.min(prog.d + 1, prog.t)} of ${prog.t}` : 'Listening…');
          tasks.push(
            transcribeFile(file, {
              language: lang,
              prompt: [ctx.product, ctx.otherParty].filter(Boolean).join('. '),
              cache: w.pieces,
              onProgress: (d, t) => {
                prog = { d, t };
                set('transcribe', { status: 'run', pct: Math.round((d / t) * 100), detail: partLabel() });
              },
              onWait: (sec) =>
                set('transcribe', {
                  status: 'run',
                  pct: Math.round((prog.d / prog.t) * 100),
                  detail: sec
                    ? `${partLabel()} · Groq's free plan allows about 2 hours of audio per hour, so it's pausing for ${fmtWait(sec)}. It carries on by itself. Keep this tab open.`
                    : partLabel(),
                }),
            }).then((r) => {
              w.segments = r.segments;
              w.duration = fileDur || r.duration;
              set('transcribe', { status: 'ok', detail: `${r.segments.length} lines · ${fmtDuration(w.duration)}` });
            }),
          );
        }
        await Promise.all(tasks);
      } else if (!w.segments) {
        set('upload', { status: 'skip' });
        w.segments = parsePastedTranscript(pasted);
        w.duration = w.segments[w.segments.length - 1]?.end || 0;
        w.audioUrl = null;
        set('transcribe', { status: 'ok', detail: `${w.segments.length} lines from pasted text` });
      }

      current = 'save';
      if (!w.saved) {
        set('save', { status: 'run' });
        await api<Recording>('/api/recordings', {
          body: { id: w.id, title: title || 'Untitled call', callDate, context: ctx, audioUrl: w.audioUrl, duration: w.duration, segments: w.segments, source: mode, language: lang },
        });
        w.saved = true;
        w.labeled = w.segments!.some((s) => s.speaker !== '?');
        set('save', { status: 'ok' });
      }

      current = 'speakers';
      if (!w.labeled) {
        set('speakers', { status: 'run', detail: 'Working out who is you and who is them…' });
        try {
          await detectSpeakers(w.id!, (d, t) => set('speakers', { status: 'run', pct: Math.round((d / t) * 100), detail: `${d} of ${t} lines done…` }));
          set('speakers', { status: 'ok', detail: 'You can correct any line later in the transcript.' });
        } catch (e: any) {
          set('speakers', { status: 'err', detail: `Skipped (${e.message}). The analysis will infer speakers itself.` });
        }
        w.labeled = true;
      } else set('speakers', { status: 'ok', detail: 'Taken from your transcript' });

      current = 'analyze';
      set('analyze', { status: 'run', detail: 'Usually 30–120 seconds. Hang tight.' });
      const a = await api<Analysis>('/api/analyze', { body: { recordingId: w.id, ...books, focus } });
      set('analyze', { status: 'ok' });
      router.push(`/r/${w.id}?a=${a.id}`);
    } catch (e: any) {
      set(current, { status: 'err', detail: e.message });
      setFailed(e.message);
    }
  }

  const STEP_LABELS: [StepKey, string][] = [
    ['upload', 'Save audio to the cloud'],
    ['transcribe', 'Transcribe the conversation'],
    ['save', 'Store transcript'],
    ['speakers', 'Identify speakers'],
    ['analyze', 'Analyse with your chosen books'],
  ];


  const HEAD = {
    1: ['Step one', <>Add your call.</>, 'Upload the recording, or paste a transcript you already have. A little context makes the feedback much sharper.'],
    2: ['Step two', <>Choose your lens.</>, 'Pick the books your call should be judged by. Each one looks for different behaviours.'],
    3: ['Step three', <>Listening closely…</>, 'This runs step by step. If anything fails, you can retry from that exact point.'],
  } as const;

  return (
    <main className="shell narrow">
      <SetupNotice cfg={cfg} />
      <div className="stepper reveal">
        {['Call & context', 'Books', 'Report'].map((label, i) => (
          <div key={label} className={`s ${step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}`}>
            <i>{step > i + 1 ? <Icon name="check" size={12} stroke={2} /> : i + 1}</i>
            {label}
          </div>
        ))}
      </div>
      <div className="reveal" style={{ marginBottom: 48 }} key={step}>
        <h1 className="h1" style={{ marginTop: 18 }}>{HEAD[step][1]}</h1>
        <p className="lede" style={{ marginTop: 14 }}>{HEAD[step][2]}</p>
      </div>

      {step === 1 && (
        <>
          <div className="seg reveal" style={{ marginBottom: 20 }}>
            <button className={mode === 'audio' ? 'on' : ''} onClick={() => setMode('audio')}>
              Upload audio
            </button>
            <button className={mode === 'text' ? 'on' : ''} onClick={() => setMode('text')}>
              Paste a transcript
            </button>
          </div>

          {mode === 'audio' ? (
            <div
              className={`drop bezel reveal ${over ? 'over' : ''}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                pick(e.dataTransfer.files[0]);
              }}
            >
              <div className="core">
                <input ref={inputRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.webm" hidden onChange={(e) => pick(e.target.files?.[0])} />
                <div>
                  <div className="ico">
                    <Icon name={file ? 'wave' : 'upload'} size={30} />
                  </div>
                  {file ? (
                    <>
                      <div className="h3">{file.name}</div>
                      <p className="faint small" style={{ marginTop: 6 }}>
                        <span className="mono">{(file.size / 1024 / 1024).toFixed(1)} MB</span> · {fmtDuration(fileDur)} · click to replace
                      </p>
                      {fileDur > 6600 && !cfg?.blob && (
                        <p className="faint small" style={{ marginTop: 10, maxWidth: 420, marginInline: 'auto' }}>
                          Long call. Groq&apos;s free plan transcribes about 2 hours of audio per hour, so this takes roughly{' '}
                          {Math.round(fileDur / 1000 + Math.max(0, (fileDur - 7200) / 120))} minutes. Keep the tab open; it pauses and carries on by itself.
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="h3">Drop your recording here</div>
                      <p className="faint small" style={{ marginTop: 6 }}>or click to browse · MP3 works best · any length</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <Bezel>
              <textarea
                className="input"
                rows={12}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={'Paste the transcript. Best format, one line per turn:\n[00:05] Me: Hi Sarah, thanks for…\n[00:09] Sarah: Sure, happy to…'}
              />
              <p className="tiny faint" style={{ marginTop: 10 }}>
                Lines starting with “Me:” or “You:” are treated as you. Otherwise the first speaker is assumed to be you. You can fix it afterwards.
              </p>
            </Bezel>
          )}

          <Bezel style={{ marginTop: 20 }}>
            <div className="grid grid-2" style={{ marginBottom: 26 }}>
              <label className="field">
                <span>Name this call</span>
                <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Acme, discovery with Sarah" />
              </label>
              <div className="grid grid-2" style={{ gap: 14 }}>
                <label className="field">
                  <span>Date</span>
                  <input className="input" type="date" value={callDate} onChange={(e) => setCallDate(e.target.value)} />
                </label>
                {mode === 'audio' && (
                  <label className="field">
                    <span>Spoken language</span>
                    <select className="input" value={lang} onChange={(e) => setLang(e.target.value)}>
                      {LANGS.map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </div>
            <hr className="divider" />
            <div className="spread" style={{ marginBottom: 18 }}>
              <h3 className="h3">Context</h3>
              <span className="chip">optional · recommended</span>
            </div>
            <ContextFields value={ctx} onChange={setCtx} />
          </Bezel>

          <div className="row reveal" style={{ justifyContent: 'flex-end', marginTop: 32 }}>
            <NubButton disabled={!ready1} onClick={() => setStep(2)}>
              Choose books
            </NubButton>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <div className="reveal">
            <BookPicker value={books} onChange={setBooks} />
          </div>
          <Bezel style={{ marginTop: 28 }}>
            <label className="field">
              <span>Anything specific you want feedback on? (optional)</span>
              <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. How I handled the price objection around minute 12" />
            </label>
          </Bezel>
          <div className="spread reveal" style={{ marginTop: 32 }}>
            <button className="btn ghost" onClick={() => setStep(1)}>
              <Icon name="back" size={16} /> Back
            </button>
            <NubButton disabled={!ready2} onClick={run} icon="spark">
              Analyse call
            </NubButton>
          </div>
        </>
      )}

      {step === 3 && (
        <Bezel>
          <ul className="progress-list">
            {STEP_LABELS.filter(([k]) => !(mode === 'text' && k === 'upload')).map(([k, label]) => {
              const s = steps[k];
              return (
                <li key={k}>
                  <span className={`dot ${s.status === 'run' ? 'run' : s.status === 'ok' || s.status === 'skip' ? 'ok' : s.status === 'err' ? 'err' : ''}`}>
                    {s.status === 'ok' || s.status === 'skip' ? <Icon name="check" size={13} stroke={2} /> : s.status === 'err' ? '!' : ''}
                  </span>
                  <div style={{ flex: 1, opacity: s.status === 'idle' ? 0.45 : 1, transition: 'opacity .6s' }}>
                    <div className="h4">{label}</div>
                    {s.detail && <div className="small muted" style={{ marginTop: 2 }}>{s.detail}</div>}
                    {s.status === 'run' && s.pct != null && (
                      <div className="bar" style={{ marginTop: 12, maxWidth: 420 }}>
                        <i style={{ width: `${s.pct}%` }} />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {failed && (
            <div style={{ marginTop: 20 }}>
              <div className="alert error" style={{ marginBottom: 16 }}>
                {failed}
              </div>
              <div className="row">
                <NubButton onClick={run} icon="arrow">
                  Retry from where it stopped
                </NubButton>
                {work.current.saved && (
                  <button className="btn" onClick={() => router.push(`/r/${work.current.id}`)}>
                    Open the saved call
                  </button>
                )}
              </div>
              <p className="tiny faint" style={{ marginTop: 12 }}>Nothing is lost. Steps that already finished won’t run again.</p>
            </div>
          )}
          {!failed && <p className="tiny faint" style={{ marginTop: 18 }}>Keep this tab open until the report appears.</p>}
        </Bezel>
      )}
    </main>
  );
}
