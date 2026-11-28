import { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/api';
import { listFreeModels } from '@/lib/openrouter';
import { getSettings, saveSettings } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const settings = await getSettings();
    if (req.nextUrl.searchParams.get('models') !== '1') return ok({ settings });
    let models: any[] = [];
    let modelsError = '';
    try {
      models = await listFreeModels();
    } catch (e) {
      modelsError = (e as Error).message;
    }
    return ok({ settings, models, modelsError, envModel: process.env.OPENROUTER_MODEL || '' });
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
