'use client';

function newDeviceId(): string {
  let id = '';
  try {
    id = crypto.randomUUID?.() ?? '';
  } catch {
    // older browsers: fall through
  }
  if (!id) id = `${Date.now()}${Math.random()}${Math.random()}`;
  return id.replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
}

// Used when the browser refuses storage (some in-app browsers, private mode). It must be
// random per person: a shared fixed value made everyone in that situation "the same phone".
let memoryDeviceId: string | null = null;

export function getDeviceId(): string {
  const KEY = 'mizmor.device';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = newDeviceId();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    if (!memoryDeviceId) memoryDeviceId = newDeviceId();
    return memoryDeviceId;
  }
}

export function remember(key: string, value?: string): string {
  try {
    if (value !== undefined) localStorage.setItem(`mizmor.${key}`, value);
    return localStorage.getItem(`mizmor.${key}`) ?? '';
  } catch {
    return value ?? '';
  }
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown>) {
    super(message);
  }
}

export async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  // A campaign that was deleted: every page of it moves to the page that says so.
  const gone = res.status === 410 && data.gone && url.match(/^\/api\/c\/([^/?]+)/);
  if (gone) window.location.replace(`/c/${gone[1]}/removed`);
  if (!res.ok) throw new ApiError(data.error ?? 'משהו השתבש', res.status, data);
  return data as T;
}

/** Sends one anonymous statistics signal (a page view or a named event). Never throws, never waits. */
export function track(data: Record<string, unknown>) {
  try {
    const body = JSON.stringify({ visitor: getDeviceId(), path: location.pathname, ...data });
    if (navigator.sendBeacon?.(`/api/t`, new Blob([body], { type: 'application/json' }))) return;
    void fetch('/api/t', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  } catch {
    // statistics are optional
  }
}

/** Opens the native share sheet, or WhatsApp where that isn't available. */
export async function shareLink(url: string, text: string) {
  track({ event: 'share' });
  if (navigator.share) {
    try {
      await navigator.share({ title: text, text, url });
      return;
    } catch {
      // cancelled; fall through to nothing
      return;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
}

/** Subscribes to live updates for a campaign. Calls onChange on every change and after reconnects. */
export function subscribeLive(slug: string, onEvent: (evt: { type: string; round?: number }) => void): () => void {
  let es: EventSource | null = null;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    es = new EventSource(`/api/c/${slug}/events`);
    es.onmessage = (msg) => {
      try {
        onEvent(JSON.parse(msg.data));
      } catch {
        // ignore
      }
    };
    es.onerror = () => {
      es?.close();
      retry = setTimeout(connect, 3000);
    };
  };
  connect();

  const onVisible = () => {
    if (document.visibilityState === 'visible') onEvent({ type: 'update' });
  };
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    closed = true;
    if (retry) clearTimeout(retry);
    es?.close();
    document.removeEventListener('visibilitychange', onVisible);
  };
}

const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('he', { numeric: 'auto' }) : null;

/** "לפני 5 דקות", "אתמול" and so on. */
export function timeAgo(iso: string): string {
  const sec = (new Date(iso).getTime() - Date.now()) / 1000;
  if (!rtf) return '';
  const abs = Math.abs(sec);
  if (abs < 45) return 'הרגע';
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  return rtf.format(Math.round(sec / 86400), 'day');
}

/** The "book completed" image of a campaign, as a file ready to share. */
export async function loadDoneImage(slug: string): Promise<File | null> {
  try {
    const res = await fetch(`/c/${slug}/done-image`, { cache: 'no-store' });
    if (!res.ok) return null;
    return new File([await res.blob()], 'tehillim-done.png', { type: 'image/png' });
  } catch {
    return null;
  }
}

/**
 * Shares the "book completed" image with a line of text and the campaign link.
 * Where a phone can't share files, the image opens in a new tab to save or send from there.
 */
export async function shareDoneImage(slug: string, text: string, preloaded?: File | null) {
  track({ event: 'share-done-image' });
  const link = `${window.location.origin}/c/${slug}`;
  const file = preloaded ?? (await loadDoneImage(slug));
  if (file && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${text}\n${link}` });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  window.open(`/c/${slug}/done-image`, '_blank', 'noopener');
}
