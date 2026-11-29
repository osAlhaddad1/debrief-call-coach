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
  const [models, setModels] = useState<{ id: string; name: string; context: number }[]>([]);
  const [paid, setPaid] = useState<{ id: string; name: string; context: number; recommended?: 'quality' | 'value'; costPerHour: number }[]>([]);
  const [credit, setCredit] = useState<number | null>(null);
  const [modelsError, setModelsError] = useState('');
  const [envModel, setEnvModel] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    api<any>('/api/settings?models=1')
      .then((d) => {
        setS(d.settings);
        setModels(d.models || []);
        setPaid(d.paid || []);
        setCredit(typeof d.credit === 'number' ? d.credit : null);
        setModelsError(d.modelsError || '');
        setEnvModel(d.envModel || '');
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

  const chosenPaid = s ? paid.find((m) => m.id === s.model) : undefined;
  const fmtCost = (usd: number) => (usd < 0.01 ? 'under $0.01' : `about $${usd < 1 ? usd.toFixed(2) : usd.toFixed(1)}`);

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
              <label className="field" style={{ gridColumn: '1 / -1' }}>
                <span>Analysis model</span>
                <select className="input" value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })}>
                  <option value="auto">Free · automatic — best available free model, with fallbacks{envModel ? ` (server default: ${envModel})` : ''}</option>
                  {paid.some((m) => m.recommended) && (
                    <optgroup label="Paid · recommended (faster, more reliable, handles long calls)">
                      {paid
                        .filter((m) => m.recommended)
                        .sort((a, b) => (a.recommended === b.recommended ? b.costPerHour - a.costPerHour : a.recommended === 'quality' ? -1 : 1))
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} · {m.recommended === 'quality' ? 'top quality' : 'good value'} · {fmtCost(m.costPerHour)} per 1-hour call
                          </option>
                        ))}
                    </optgroup>
                  )}
                  <optgroup label="Free">
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {Math.round(m.context / 1000)}k context
                      </option>
                    ))}
                  </optgroup>
                  {paid.some((m) => !m.recommended) && (
                    <optgroup label="Paid · all other models">
                      {paid
                        .filter((m) => !m.recommended)
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} · {fmtCost(m.costPerHour)} per 1-hour call
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {s.model !== 'auto' && !models.some((m) => m.id === s.model) && !paid.some((m) => m.id === s.model) && <option value={s.model}>{s.model}</option>}
                </select>
                <small>
                  {modelsError ||
                    (chosenPaid
                      ? <>Paid: {fmtCost(chosenPaid.costPerHour)} per 1-hour call (estimate; the exact cost is shown on each report), charged to your OpenRouter credit.{' '}
                          {credit != null && credit > 0
                            ? <>Credit left: <b>${credit.toFixed(2)}</b>.</>
                            : <>Add credit first at <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noreferrer">openrouter.ai/settings/credits</a>.</>}
                        </>
                      : 'Free costs nothing but models can be busy or slow, and very long calls may time out. A paid model fixes that for a few cents per call.')}
                </small>
              </label>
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
