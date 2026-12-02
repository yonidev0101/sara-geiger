import { NextResponse } from 'next/server';
import { handle, rateLimited, readJson, tooMany } from '@/lib/http';
import { sameOrigin, signIn } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (rateLimited(req, 10)) return tooMany();
  if (!sameOrigin(req)) return NextResponse.json({ error: 'בקשה לא מורשית' }, { status: 403 });
  const body = await readJson(req);
  return handle(() => signIn(body.password, req.headers.get('user-agent')));
}
