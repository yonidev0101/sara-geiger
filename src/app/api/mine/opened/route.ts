import { getOpenedCampaigns } from '@/lib/campaigns';
import { handle, rateLimited, readJson, tooMany } from '@/lib/http';

export const dynamic = 'force-dynamic';

// The campaigns this phone opened. The phone proves it with the management keys it keeps.
export async function POST(req: Request) {
  if (rateLimited(req)) return tooMany();
  const body = await readJson(req);
  return handle(async () => ({ campaigns: await getOpenedCampaigns(body.campaigns) }));
}
