import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api';
import { MODEL, MODEL_NAME, estimateCost, modelPricing } from '@/lib/openrouter';
import { getSettings, saveSettings } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const settings = await getSettings();
    if (req.nextUrl.searchParams.get('models') !== '1') return ok({ settings });
    let costPerHour: number | null = null;
    try {
      const p = await modelPricing();
      if (p) costPerHour = estimateCost(p, 60);
    } catch {
      /* price is informational only */
    }
    // Remaining OpenRouter credit (only meaningful once credit has been bought).
    let credit: number | null = null;
    try {
      const key = process.env.OPENROUTER_API_KEY;
      if (key) {
        const r = await fetch('https://openrouter.ai/api/v1/credits', { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
        const d = await r.json();
        if (r.ok && d?.data) credit = Number(d.data.total_credits) - Number(d.data.total_usage);
      }
    } catch {
      /* not critical */
    }
    return ok({ settings, model: { id: MODEL, name: MODEL_NAME, costPerHour }, credit });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const b = await req.json();
    const cur = await getSettings();
    const next = {
      model: typeof b.model === 'string' ? b.model : cur.model,
      reportLanguage: typeof b.reportLanguage === 'string' ? b.reportLanguage.slice(0, 40) : cur.reportLanguage,
      transcriptionLanguage:
        typeof b.transcriptionLanguage === 'string' ? b.transcriptionLanguage.slice(0, 10) : cur.transcriptionLanguage,
      profile: b.profile && typeof b.profile === 'object' ? b.profile : cur.profile,
    };
    await saveSettings(next);
    return ok({ settings: next });
  } catch (e) {
    return fail(e);
  }
}
