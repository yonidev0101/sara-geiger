import { NextResponse } from 'next/server';
import { adminAction, getAdminState } from '@/lib/campaigns';
import { handle, rateLimited, readJson, tooMany } from '@/lib/http';
import { isOwner, sameOrigin } from '@/lib/owner';

export const dynamic = 'force-dynamic';

// A campaign's management: by its key (the opener), or by the site owner signed in to the console.
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const key = new URL(req.url).searchParams.get('key');
  return handle(async () => getAdminState(slug, key, await isOwner()));
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (rateLimited(req)) return tooMany();
  if (!sameOrigin(req)) return NextResponse.json({ error: 'בקשה לא מורשית' }, { status: 403 });
  const { slug } = await params;
  const body = await readJson(req);
  return handle(async () => adminAction(slug, body, await isOwner()));
}
