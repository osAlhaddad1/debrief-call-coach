'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client';

export interface AppConfig {
  storage: 'redis' | 'file' | 'none';
  blob: boolean;
  groq: boolean;
  openrouter: boolean;
  mock: boolean;
}

export function useConfig() {
  const [cfg, setCfg] = useState<AppConfig | null>(null);
  useEffect(() => {
    api<AppConfig>('/api/config').then(setCfg).catch(() => {});
  }, []);
  return cfg;
}

export default function SetupNotice({ cfg }: { cfg: AppConfig | null }) {
  if (!cfg) return null;
  if (cfg.mock)
    return (
      <div className="alert warn reveal" style={{ marginBottom: 40 }}>
        Demo mode (MOCK_AI=1): transcripts and reports are sample data. Remove MOCK_AI to use the real AI.
      </div>
    );
  const missing = [
    cfg.storage === 'none' && 'Upstash Redis database (stores your reports)',
    !cfg.openrouter && 'OPENROUTER_API_KEY (writes the analysis)',
    !cfg.groq && 'GROQ_API_KEY (turns audio into text)',
  ].filter(Boolean);
  if (!missing.length) return null;
  return (
    <div className="alert warn reveal" style={{ marginBottom: 40 }}>
      <span>
        <b>Setup not finished.</b> Missing: {missing.join(' · ')}. See the README for the 15-minute setup.
      </span>
    </div>
  );
}
