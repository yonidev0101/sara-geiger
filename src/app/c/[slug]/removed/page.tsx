import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AppFrame } from '@/components/AppShell';
import { getGoneCampaign, getState, UserError } from '@/lib/campaigns';
import { dedicationLine } from '@/lib/dedication';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'החלוקה הוסרה', robots: { index: false } };

// Where every link of a deleted campaign leads, so people understand why it no longer works.
export default async function RemovedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const gone = await getGoneCampaign(slug);
  if (!gone) {
    try {
      await getState(slug, null);
    } catch (err) {
      if (err instanceof UserError && err.status === 404) notFound();
      throw err;
    }
    redirect(`/c/${slug}`);
  }

  return (
    <AppFrame title="החלוקה הוסרה">
      <section className="gone">
        <div className="gone-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 19.5V5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2Zm0 0A2 2 0 0 0 6 21.5h12" />
          </svg>
        </div>
        <h1 className="h1">החלוקה הזאת הסתיימה</h1>
        <p className="lead">
          החלוקה <b>״{gone.title}״</b> הוסרה, ולכן הקישור כבר לא פעיל.
        </p>
        {gone.dedication && <p className="muted" style={{ margin: 0 }}>{dedicationLine(gone.dedication)}</p>}
        <p className="muted" style={{ fontSize: 14, margin: '6px 0 0' }}>תודה לכל מי שקרא. אפשר להמשיך באחת החלוקות הפעילות, או לפתוח חלוקה חדשה.</p>
        <div className="stack" style={{ width: '100%', marginTop: 12, gap: 10 }}>
          <Link href="/" className="btn btn-block">לחלוקות הפעילות</Link>
          <Link href="/new" className="btn btn-secondary btn-block">פתיחת חלוקה חדשה</Link>
          <Link href="/tehillim" className="btn btn-ghost btn-block">לקרוא תהילים</Link>
        </div>
      </section>
    </AppFrame>
  );
}
