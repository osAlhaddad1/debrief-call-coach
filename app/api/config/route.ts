import { ok, isMock } from '@/lib/api';
import { storageMode } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  return ok({
    storage: storageMode(),
    blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    groq: Boolean(process.env.GROQ_API_KEY),
    openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    mock: isMock(),
  });
}
