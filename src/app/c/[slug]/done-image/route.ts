import { getState } from '@/lib/campaigns';
import { dedicationParts } from '@/lib/dedication';
import { ogDone } from '@/lib/og';

export const dynamic = 'force-dynamic';

// The image shared from the "book completed" screen.
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const s = await getState(slug, null);
    const d = dedicationParts(s.campaign.dedication);
    return ogDone({
      dedicationLabel: d.label,
      dedicationName: d.name,
      title: s.campaign.title,
      participants: s.participants,
      books: Math.max(1, s.campaign.completedRounds),
      units: s.counts.total,
      unitWord: s.campaign.kind === 'chapters' ? 'פרקים' : 'חלקים',
    });
  } catch {
    return new Response('not found', { status: 404 });
  }
}
