import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { COOKIE, verifyToken } from '@/lib/auth';

// Issues short-lived upload tokens so the browser can send large audio files
// straight to Vercel Blob (bypassing the 4.5 MB serverless request limit).
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        const token = (await cookies()).get(COOKIE)?.value;
        if (!(await verifyToken(token))) throw new Error('Not logged in');
        return {
          allowedContentTypes: ['audio/*', 'video/mp4', 'video/webm', 'application/octet-stream'],
          addRandomSuffix: true,
          maximumSizeInBytes: 500 * 1024 * 1024,
        };
      },
      onUploadCompleted: async () => {},
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
