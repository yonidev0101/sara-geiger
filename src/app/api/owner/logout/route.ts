import { NextResponse } from 'next/server';
import { handle, readJson } from '@/lib/http';
import { sameOrigin, signOut } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'בקשה לא מורשית' }, { status: 403 });
  const body = await readJson(req);
  return handle(() => signOut(body.everywhere === true));
}
