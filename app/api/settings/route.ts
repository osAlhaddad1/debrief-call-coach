import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api';
import { estimateCost, listModels } from '@/lib/openrouter';
import { getSettings, saveSettings } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const settings = await getSettings();
    if (req.nextUrl.searchParams.get('models') !== '1') return ok({ settings });
    let models: any[] = [];
    let paid: any[] = [];
    let modelsError = '';
    try {
      const all = await listModels();
      models = all.free;
      paid = all.paid.map((m) => ({ id: m.id, name: m.name, context: m.context, recommended: m.recommended, costPerHour: estimateCost(m, 60) }));
    } catch (e) {
      modelsError = (e as Error).message;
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
    return ok({ settings, models, paid, credit, modelsError, envModel: process.env.OPENROUTER_MODEL || '' });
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
