import { handle } from '@/lib/http';
import { requireOwner, securityState } from '@/lib/owner';

export const dynamic = 'force-dynamic';

export async function GET() {
  return handle(async () => {
    await requireOwner();
    return securityState();
  });
}
