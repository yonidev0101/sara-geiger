import { NextResponse } from 'next/server';
import { recordHit } from '@/lib/analytics';
import { rateLimited, readJson } from '@/lib/http';
import { OWNER_COOKIE } from '@/lib/owner';

export const dynamic = 'force-dynamic';

// Anonymous visit beacon. Always answers 204: statistics must never get in a reader's way.
export async function POST(req: Request) {
  const skip = rateLimited(req, 120) || req.headers.get('cookie')?.includes(`${OWNER_COOKIE}=`);
  if (!skip) {
    const body = await readJson(req);
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
    await recordHit(body, req.headers.get('user-agent'), host).catch((err) => console.error('[hits]', err instanceof Error ? err.message : err));
  }
  return new NextResponse(null, { status: 204 });
}
