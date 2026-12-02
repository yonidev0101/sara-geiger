import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { LogoMark } from '@/components/Logo';
import { getState, GONE, UserError } from '@/lib/campaigns';
import { dedicationParts } from '@/lib/dedication';
import { site } from '@/lib/site';
import { PrintButton } from './PrintButton';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'דף להדפסה', robots: { index: false } };

// One A4 page to hang where people gather: the dedication, a QR code to the campaign, and one line of how-to.
export default async function PrintPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let state;
  try {
    state = await getState(slug, null);
  } catch (err) {
    if (err instanceof UserError && err.status === 404) notFound();
    if (err instanceof UserError && err.status === GONE) redirect(`/c/${slug}/removed`);
    throw err;
  }
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  const url = `${proto}://${host}/c/${slug}`;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1C2638', light: '#0000' } });
  const d = dedicationParts(state.campaign.dedication);
  const many = state.campaign.kind === 'chapters' ? 'פרק' : 'חלק';

  return (
    <div className="print-page">
      <PrintButton />
      <article className="print-sheet">
        <div className="print-brand"><LogoMark size={40} /> {site.brandName}</div>
        <div className="print-eyebrow">{d.label}</div>
        <h1 className="print-name">{d.name}</h1>
        <div className="print-title">{state.campaign.title}</div>
        <div className="print-rule" />
        <p className="print-lead">חלוקת ספר תהילים משותפת. הצטרפו ובחרו {many} לקריאה.</p>
        <div className="print-qr" dangerouslySetInnerHTML={{ __html: qr }} />
        <ol className="print-steps">
          <li>סורקים את הקוד במצלמה של הטלפון</li>
          <li>בוחרים {many} פנוי וכותבים שם</li>
          <li>קוראים באתר ומסמנים ״קראתי״</li>
        </ol>
        <div className="print-url" dir="ltr">{url.replace(/^https?:\/\//, '')}</div>
      </article>
    </div>
  );
}
