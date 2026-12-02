import { handle } from '@/lib/http';
import { isOwner, ownerConfigured } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function GET() {
  return handle(async () => ({ owner: await isOwner(), configured: ownerConfigured() }));
}
