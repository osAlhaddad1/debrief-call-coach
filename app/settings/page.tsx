'use client';
import { useEffect, useState } from 'react';
import ContextFields from '@/components/ContextFields';
import { useConfig } from '@/components/SetupNotice';
import { Eyebrow, NubButton } from '@/components/ui';
import { api } from '@/lib/client';
import type { Settings } from '@/lib/types';

const REPORT_LANGS = ['English', 'Arabic', 'Dutch', 'German', 'French', 'Spanish', 'Turkish'];
const STT_LANGS = [
  ['auto', 'Detect automatically'],
  ['en', 'English'],
  ['ar', 'Arabic'],
  ['nl', 'Dutch'],
  ['de', 'German'],
  ['fr', 'French'],
  ['es', 'Spanish'],
  ['tr', 'Turkish'],
];

export default function SettingsPage() {
  const cfg = useConfig();
  const [s, setS] = useState<Settings | null>(null);
  const [model, setModel] = useState<{ id: string; name: string; costPerHour: number | null } | null>(null);
  const [credit, setCredit] = useState<number | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    api<any>('/api/settings?models=1')
      .then((d) => {
        setS(d.settings);
        setModel(d.model || null);
        setCredit(typeof d.credit === 'number' ? d.credit : null);
      })
      .catch((e) => setError(e.message));
  }, []);

  async function save() {
    setState('saving');
    try {
      await api('/api/settings', { method: 'PUT', body: s });
      setState('saved');
      setTimeout(() => setState('idle'), 2000);
    } catch (e: any) {
      setError(e.message);
      setState('idle');
    }
  }

  const fmtCost = (usd: number) => (usd > 0 && usd < 0.01 ? 'under $0.01' : `$${usd.toFixed(2)}`);

  const Status = ({ ok, label }: { ok: boolean; label: string }) => (
    <div className="spread" style={{ boxShadow: 'inset 0 -1px 0 var(--hair)', padding: '14px 0' }}>
      <span className="small">{label}</span>
      <span className={`chip ${ok ? 'good' : 'bad'}`}>{ok ? 'Connected' : 'Missing'}</span>
    </div>
  );

  return (
    <main className="shell narrow">
      <div className="spread reveal" style={{ alignItems: 'flex-end', marginBottom: 56 }}>
        <div>
          <h1 className="display" style={{ marginTop: 22 }}>
            Make it yours.
          </h1>
        </div>
        <NubButton onClick={save} disabled={!s || state === 'saving'} icon="check">
          {state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Save settings'}
        </NubButton>
      </div>
      {error && <div className="alert error" style={{ marginBottom: 16 }}>{error}</div>}
      {s && (
        <>
          <div className="bezel reveal"><div className="core">
            <h3 className="h3">About you</h3>
            <p className="small muted" style={{ margin: '4px 0 22px' }}>Pre-filled on every new call so you don’t have to retype it.</p>
            <ContextFields value={s.profile} onChange={(profile) => setS({ ...s, profile })} showCallSpecific={false} />
          </div></div>

          <div className="bezel reveal" style={{ marginTop: 20 }}><div className="core">
            <h3 className="h3" style={{ marginBottom: 18 }}>AI</h3>
            <div className="grid grid-2">
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <span>Analysis model</span>
                <div className="input" style={{ display: 'flex', alignItems: 'center' }}>{model?.name || 'Claude Sonnet 5.5'}</div>
                <small>
                  {model?.costPerHour != null && <>About {fmtCost(model.costPerHour)} per 1-hour call (the exact cost is shown on each report), charged to your OpenRouter credit. </>}
                  {credit != null && credit > 0 ? (
                    <>Credit left: <b>{fmtCost(credit)}</b>.</>
                  ) : (
                    <>
                      Add credit at{' '}
                      <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noreferrer">
                        openrouter.ai/settings/credits
                      </a>{' '}
                      to run analyses.
                    </>
                  )}
                </small>
              </div>
              <label className="field">
                <span>Report language</span>
                <select className="input" value={s.reportLanguage} onChange={(e) => setS({ ...s, reportLanguage: e.target.value })}>
                  {REPORT_LANGS.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Default spoken language of calls</span>
                <select className="input" value={s.transcriptionLanguage} onChange={(e) => setS({ ...s, transcriptionLanguage: e.target.value })}>
                  {STT_LANGS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div></div>
        </>
      )}

      {cfg && (
        <div className="bezel reveal" style={{ marginTop: 20 }}><div className="core">
          <h3 className="h3" style={{ marginBottom: 10 }}>Connections</h3>
          <Status ok={cfg.storage !== 'none'} label={`Database (${cfg.storage === 'redis' ? 'Upstash Redis — cloud' : cfg.storage === 'file' ? 'local file — this computer only' : 'not connected'})`} />
          <Status ok={cfg.blob || cfg.storage === 'file'} label={`Audio storage (${cfg.blob ? 'Vercel Blob — cloud' : 'local folder'})`} />
          <Status ok={cfg.openrouter || cfg.mock} label="OpenRouter (analysis)" />
          <Status ok={cfg.groq || cfg.mock} label="Groq Whisper (transcription)" />
          <p className="tiny muted" style={{ marginTop: 10 }}>Keys are set as environment variables on the server — they are never shown in the browser.</p>
        </div></div>
      )}
    </main>
  );
}
