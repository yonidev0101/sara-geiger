// A small reading of the browser's User-Agent: enough for "phone or computer, which system,
// which browser". Nothing here identifies a person.

export interface UaInfo {
  device: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  bot: boolean;
}

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp\/|telegrambot|preview|headless|lighthouse|curl|wget|python|node-fetch|axios|monitor|uptime/i;

export function parseUa(ua: string | null): UaInfo {
  const s = ua ?? '';
  const bot = !s || BOT.test(s);
  const tablet = /iPad|Tablet|(Android(?!.*Mobile))/i.test(s);
  const mobile = !tablet && /Mobi|iPhone|iPod|Android/i.test(s);
  const os = /iPhone|iPad|iPod/i.test(s)
    ? 'iOS'
    : /Android/i.test(s)
      ? 'Android'
      : /Windows/i.test(s)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(s)
          ? 'Mac'
          : /Linux|CrOS/i.test(s)
            ? 'Linux'
            : 'אחר';
  const browser = /FBAN|FBAV/i.test(s)
    ? 'פייסבוק'
    : /Instagram/i.test(s)
      ? 'אינסטגרם'
      : /SamsungBrowser/i.test(s)
        ? 'Samsung'
        : /EdgA?\//i.test(s)
          ? 'Edge'
          : /OPR\/|Opera/i.test(s)
            ? 'Opera'
            : /Firefox|FxiOS/i.test(s)
              ? 'Firefox'
              : /CriOS|Chrome/i.test(s)
                ? 'Chrome'
                : /Safari/i.test(s)
                  ? 'Safari'
                  : 'אחר';
  return { device: tablet ? 'tablet' : mobile ? 'mobile' : 'desktop', os, browser, bot };
}

/** A short label for a signed-in device in the console, such as "iOS · Safari". */
export function deviceLabel(ua: string | null): string {
  const u = parseUa(ua);
  return `${u.os} · ${u.browser}`;
}
