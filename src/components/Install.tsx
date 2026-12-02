'use client';

import { useEffect, useState } from 'react';
import { Sheet } from './Sheet';
import { remember, track } from './client';
import { site } from '@/lib/site';

// Installing the site as an app: one card on the home page, and one short guide.
// Android (Chrome, Edge, Samsung) offers its own install window, which the browser hands us once per visit:
// it is caught here as soon as the site loads, so the card can open it later in one tap.
// iPhone has no such window, so the guide shows the two taps in Safari's share menu.

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type W = Window & { __mzInstall?: InstallEvent | null };
type Platform = 'ios' | 'android' | 'other';

const DISMISS_KEY = 'install.dismissed';

/** Starts listening for the browser's install offer. Called once, from the root layout. */
export function listenForInstall() {
  const w = window as W;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    w.__mzInstall = e as InstallEvent;
    window.dispatchEvent(new Event('mz-install-ready'));
  });
  window.addEventListener('appinstalled', () => {
    w.__mzInstall = null;
    remember(DISMISS_KEY, '1');
    track({ event: 'installed' });
    window.dispatchEvent(new Event('mz-install-ready'));
  });
}

export function platform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; a touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

export function isInstalled(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** Opens the phone's own install window when there is one; returns false when the guide is needed instead. */
async function nativeInstall(): Promise<boolean> {
  const w = window as W;
  const e = w.__mzInstall;
  if (!e) return false;
  track({ event: 'install-prompt' });
  await e.prompt();
  const { outcome } = await e.userChoice;
  w.__mzInstall = null;
  if (outcome === 'accepted') remember(DISMISS_KEY, '1');
  return true;
}

/** The home-page card. Shown only on a phone, only before the site is installed, and never again once closed. */
export function InstallCard() {
  const [show, setShow] = useState(false);
  const [guide, setGuide] = useState<Platform | null>(null);

  useEffect(() => {
    const check = () => setShow(platform() !== 'other' && !isInstalled() && !remember(DISMISS_KEY));
    check();
    window.addEventListener('mz-install-ready', check);
    return () => window.removeEventListener('mz-install-ready', check);
  }, []);

  if (!show) return guide ? <InstallGuide platform={guide} onClose={() => setGuide(null)} /> : null;

  async function install() {
    if (!(await nativeInstall())) {
      track({ event: 'install-guide' });
      setGuide(platform());
    }
    if (remember(DISMISS_KEY)) setShow(false);
  }

  function dismiss() {
    remember(DISMISS_KEY, '1');
    track({ event: 'install-dismiss' });
    setShow(false);
  }

  return (
    <>
      <section className="install-card" aria-label="התקנה כאפליקציה">
        <img src="/icons/icon-192.png" alt="" width={48} height={48} className="install-icon" />
        <div className="grow">
          <div className="install-title">{site.brandName} כאפליקציה</div>
          <div className="install-sub">פתיחה מהירה ממסך הבית, ותזכורות לפרקים שלקחתם</div>
        </div>
        <button className="btn btn-sm" onClick={install}>התקנה</button>
        <button className="install-close" onClick={dismiss} aria-label="לא עכשיו">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </section>
      {guide && <InstallGuide platform={guide} onClose={() => setGuide(null)} />}
    </>
  );
}

/** The two or three taps, for a phone that has no install window of its own. */
export function InstallGuide({ platform: p, onClose }: { platform: Platform; onClose: () => void }) {
  const ios = p === 'ios';
  return (
    <Sheet label="הוספה למסך הבית" onClose={onClose}>
      <div className="install-guide">
        <img src="/icons/icon-192.png" alt="" width={64} height={64} className="install-icon big" />
        <h2 className="sheet-title" style={{ textAlign: 'center' }}>הוספה למסך הבית</h2>
        <p className="muted" style={{ textAlign: 'center', margin: '0 0 18px' }}>
          האתר ייפתח כמו אפליקציה, במסך מלא{ios ? ', ויוכל לשלוח לכם תזכורות' : ''}.
        </p>
        <ol className="install-steps">
          {ios ? (
            <>
              <li><span>לחצו על כפתור השיתוף <small className="muted">(או קודם על ⋯)</small></span><span className="install-key" aria-label="שיתוף"><ShareGlyph /></span></li>
              <li><span>גללו ובחרו ״הוספה למסך הבית״</span><span className="install-key" aria-hidden="true"><PlusGlyph /></span></li>
              <li><span>לחצו ״הוספה״ בפינה העליונה</span></li>
            </>
          ) : (
            <>
              <li><span>לחצו על התפריט של הדפדפן</span><span className="install-key" aria-label="תפריט"><DotsGlyph /></span></li>
              <li><span>בחרו ״התקנת אפליקציה״ או ״הוספה למסך הבית״</span></li>
            </>
          )}
        </ol>
        {ios && <p className="install-note">לא רואים את הכפתור? פתחו קודם את הקישור בספארי.</p>}
        <button className="btn btn-block" style={{ marginTop: 18 }} onClick={onClose}>הבנתי</button>
      </div>
    </Sheet>
  );
}

const g = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" {...g} /><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16" {...g} /></svg>
);
const PlusGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" {...g} /><path d="M12 8.5v7M8.5 12h7" {...g} /></svg>
);
const DotsGlyph = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5.5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="18.5" r="1.7" /></svg>
);
