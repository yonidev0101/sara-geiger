import { getOwnerCampaigns } from '@/lib/analytics';
import { handle } from '@/lib/http';
import { requireOwner } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function GET() {
  return handle(async () => {
    await requireOwner();
    return { campaigns: await getOwnerCampaigns() };
  });
}
