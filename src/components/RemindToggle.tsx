'use client';

import { useEffect, useState } from 'react';
import { api, getDeviceId, track } from './client';
import { InstallGuide, isInstalled, platform } from './Install';

// One quiet line under "my" chapters: "remind me if I don't finish".
// It shows only on a phone that can receive notifications (on iPhone: after adding the site to the home screen),
// and only while something taken here is still unread.

type State = 'hidden' | 'off' | 'on' | 'busy' | 'blocked' | 'failed' | 'install';

function supported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function keyBytes(base64: string): Uint8Array {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register('/sw.js');
}

export function RemindToggle({ slug, open }: { slug: string; /** Something here is taken and not yet read. */ open: boolean }) {
  const [state, setState] = useState<State>('hidden');
  const [key, setKey] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);

  useEffect(() => {
    if (!open) return;
    // On iPhone, notifications work only once the site is on the home screen: say so instead of hiding the line.
    if (!supported()) {
      if (platform() === 'ios' && !isInstalled()) setState('install');
      return;
    }
    let live = true;
    api<{ key: string | null; on: boolean }>(`/api/c/${slug}/remind?device=${getDeviceId()}`)
      .then((r) => {
        if (!live || !r.key) return;
        setKey(r.key);
        setState(r.on && Notification.permission === 'granted' ? 'on' : Notification.permission === 'denied' ? 'blocked' : 'off');
      })
      .catch(() => {});
    return () => { live = false; };
  }, [slug, open]);

  if (!open || state === 'hidden') return null;

  async function turnOn() {
    if (!key) return;
    setState('busy');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource }));
      await api(`/api/c/${slug}/remind`, { device: getDeviceId(), subscription: sub.toJSON() });
      track({ event: 'remind-on' });
      setState('on');
    } catch {
      setState('failed');
    }
  }

  async function turnOff() {
    setState('busy');
    await api(`/api/c/${slug}/remind`, { device: getDeviceId(), off: true }).catch(() => {});
    setState('off');
  }

  if (state === 'install') {
    return (
      <>
        <div className="remind-row">
          <Bell on={false} />
          <span className="grow">לקבלת תזכורות, הוסיפו את האתר למסך הבית</span>
          <button className="text-btn" onClick={() => { track({ event: 'install-guide-remind' }); setGuide(true); }}>איך?</button>
        </div>
        {guide && <InstallGuide platform="ios" onClose={() => setGuide(false)} />}
      </>
    );
  }

  return (
    <div className={`remind-row ${state === 'on' ? 'on' : ''}`}>
      <Bell on={state === 'on'} />
      {state === 'on' ? (
        <>
          <span className="grow">נזכיר לך אם עוד לא סימנת</span>
          <button className="text-btn" onClick={turnOff}>ביטול</button>
        </>
      ) : state === 'blocked' ? (
        <span className="grow muted">ההתראות חסומות בטלפון הזה. אפשר להפעיל אותן בהגדרות הדפדפן.</span>
      ) : state === 'failed' ? (
        <>
          <span className="grow muted">לא הצלחנו להפעיל תזכורת בטלפון הזה.</span>
          <button className="text-btn" onClick={turnOn}>לנסות שוב</button>
        </>
      ) : (
        <button className="remind-btn grow" onClick={turnOn} disabled={state === 'busy'}>
          להזכיר לי אם לא אסיים
        </button>
      )}
    </div>
  );
}

function Bell({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" fill="none" />
    </svg>
  );
}
