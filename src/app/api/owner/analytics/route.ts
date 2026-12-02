import { getAnalytics } from '@/lib/analytics';
import { handle } from '@/lib/http';
import { requireOwner } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(async () => {
    await requireOwner();
    return getAnalytics(new URL(req.url).searchParams.get('days'));
  });
}
