'use client';

import { useEffect } from 'react';
import { listenForInstall } from './Install';

export function SwRegister() {
  useEffect(() => {
    // Caught on every page, since the browser offers installing only once per visit.
    listenForInstall();
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return null;
}
