'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { track } from './client';

/**
 * Counts page views for the site's own statistics. Anonymous: no cookie, no IP, no outside service.
 * Browsers that ask not to be tracked (Do Not Track / Global Privacy Control) are not counted.
 */
export function Track() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || optedOut()) return;
    let entry = false;
    try {
      entry = !sessionStorage.getItem('mizmor.visit');
      sessionStorage.setItem('mizmor.visit', '1');
    } catch {
      entry = false;
    }
    const params = new URLSearchParams(location.search);
    track({
      entry,
      referrer: entry ? document.referrer : undefined,
      tag: entry ? params.get('s') ?? params.get('utm_source') : undefined,
      standalone: window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    });
  }, [pathname]);

  useEffect(() => {
    const onInstalled = () => !optedOut() && track({ event: 'install' });
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, []);

  return null;
}

function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1';
}
