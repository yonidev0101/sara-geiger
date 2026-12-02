import { NextResponse } from 'next/server';
import { UserError } from './campaigns';
import { DbConfigError } from './db';

type Globals = { __hits?: Map<string, { n: number; reset: number }> };
const g = globalThis as unknown as Globals;

/**
 * A small in-memory limit per IP and per route, enough to stop accidental floods.
 * Each route counts on its own, so statistics beacons never use up the quota for taking chapters.
 */
export function rateLimited(req: Request, max = 60, windowMs = 60_000): boolean {
  const hits = (g.__hits ??= new Map());
  const route = new URL(req.url).pathname.replace(/^\/api\/c\/[^/]+/, '/api/c/*');
  const ip = `${req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'}|${route}`;
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { n: 1, reset: now + windowMs });
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    return false;
  }
  entry.n++;
  return entry.n > max;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function handle(fn: () => Promise<unknown>) {
  return fn()
    .then((data) => NextResponse.json(data ?? { ok: true }))
    .catch((err: unknown) => {
      if (err instanceof UserError) {
        return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
      }
      console.error(err);
      if (err instanceof DbConfigError) {
        return NextResponse.json({ error: 'בסיס הנתונים לא מחובר לאתר (DATABASE_URL חסר).' }, { status: 503 });
      }
      const code = (err as { code?: string }).code;
      if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'ETIMEDOUT' || code === '28P01') {
        return NextResponse.json({ error: 'אין חיבור לבסיס הנתונים. בדקו את /api/health.' }, { status: 503 });
      }
      return NextResponse.json({ error: 'משהו השתבש. נסו שוב בעוד רגע.' }, { status: 500 });
    });
}

export function tooMany() {
  return NextResponse.json({ error: 'יותר מדי בקשות. נסו שוב בעוד דקה.' }, { status: 429 });
}
