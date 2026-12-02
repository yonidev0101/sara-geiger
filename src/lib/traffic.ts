// Pure helpers for the site statistics: which page a path is, and where a visit came from.

export type PageKind =
  | 'home'
  | 'campaign'
  | 'book'
  | 'unit'
  | 'reader'
  | 'take-link'
  | 'manage'
  | 'mine'
  | 'tehillim'
  | 'letters'
  | 'new'
  | 'privacy'
  | 'other';

export const PAGE_LABELS: Record<PageKind, string> = {
  home: 'דף הבית',
  campaign: 'דף חלוקה',
  book: 'ספר שלי',
  unit: 'פרק שלקחתי',
  reader: 'קורא התהילים',
  'take-link': 'קישור לפרק (וואטסאפ)',
  manage: 'ניהול חלוקה',
  mine: 'הקריאה שלי',
  tehillim: 'תהילים חופשי',
  letters: 'קי״ט לפי אותיות',
  new: 'פתיחת חלוקה',
  privacy: 'פרטיות',
  other: 'אחר',
};

export const SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'וואטסאפ',
  direct: 'כניסה ישירה',
  google: 'גוגל',
  facebook: 'פייסבוק',
  instagram: 'אינסטגרם',
  telegram: 'טלגרם',
  email: 'מייל',
  app: 'מסך הבית (אפליקציה)',
  other: 'אתרים אחרים',
};

export function classifyPath(path: string): { page: PageKind; slug: string | null } {
  const c = path.match(/^\/c\/([^/?#]+)(?:\/([^/?#]+))?/);
  if (c) {
    const sub = c[2];
    const page: PageKind =
      !sub ? 'campaign' : sub === 'book' ? 'book' : sub === 'u' ? 'unit' : sub === 'read' ? 'reader' : sub === 't' ? 'take-link' : sub === 'manage' ? 'manage' : 'other';
    return { page, slug: decodeURIComponent(c[1]).slice(0, 40) };
  }
  if (path === '/') return { page: 'home', slug: null };
  if (path.startsWith('/mine')) return { page: 'mine', slug: null };
  if (path.startsWith('/tehillim/letters')) return { page: 'letters', slug: null };
  if (path.startsWith('/tehillim')) return { page: 'tehillim', slug: null };
  if (path.startsWith('/new')) return { page: 'new', slug: null };
  if (path.startsWith('/privacy')) return { page: 'privacy', slug: null };
  return { page: 'other', slug: null };
}

/** Where a visit came from: a tag on the link first, then the app it opened in, then the referring site. */
export function classifySource(tag: string | null, referrer: string | null, ua: string, standalone: boolean, ownHost: string | null): string {
  if (tag) {
    const t = tag.toLowerCase();
    if (t.startsWith('wa') || t.includes('whatsapp')) return 'whatsapp';
    if (t.includes('mail')) return 'email';
    if (t.includes('fb') || t.includes('facebook')) return 'facebook';
    if (t.includes('tg') || t.includes('telegram')) return 'telegram';
  }
  if (/FBAN|FBAV/i.test(ua)) return 'facebook';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/Telegram/i.test(ua)) return 'telegram';
  let host = '';
  try {
    host = referrer ? new URL(referrer).host.toLowerCase() : '';
  } catch {
    host = (referrer ?? '').toLowerCase();
  }
  if (referrer?.startsWith('android-app://com.whatsapp') || /whatsapp|wa\.me/.test(host)) return 'whatsapp';
  if (!host || (ownHost && host === ownHost)) return standalone ? 'app' : 'direct';
  if (/google\./.test(host)) return 'google';
  if (/facebook\.com|fb\.com|fb\.me/.test(host)) return 'facebook';
  if (/instagram\.com/.test(host)) return 'instagram';
  if (/t\.me|telegram/.test(host)) return 'telegram';
  if (/mail\.|outlook|gmail/.test(host)) return 'email';
  return 'other';
}

