import { reminderStatus, turnOffReminder, turnOnReminder } from '@/lib/push';
import { handle, rateLimited, readJson, tooMany } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return handle(() => reminderStatus(slug, new URL(req.url).searchParams.get('device')));
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (rateLimited(req, 20)) return tooMany();
  const { slug } = await params;
  const body = await readJson(req);
  return handle(() => (body.off ? turnOffReminder(slug, body.device) : turnOnReminder(slug, body)));
}
