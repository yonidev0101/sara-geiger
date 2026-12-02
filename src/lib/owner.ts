import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { UserError } from './campaigns';
import { query, tx } from './db';
import { deviceLabel } from './ua';

// The site owner's console.
//
// How it is protected:
// 1. The password lives only in the server's settings (ADMIN_PASSWORD on Railway), never in the code.
// 2. A correct password gives this browser a random 256-bit session in an httpOnly, Secure, SameSite=Strict
//    cookie. Page scripts cannot read it and other sites cannot send it. The database keeps only its hash.
// 3. Wrong passwords lock new sign-ins: 5 in a row lock for 15 minutes, and each further lock doubles
//    (up to a day). The count is kept in the database, so a restart does not reset it. Devices already
//    signed in keep working during a lock.
// 4. Every sign-in attempt and every action in the console is logged.
// 5. "Sign out everywhere" ends every session at once.

export const OWNER_COOKIE = 'mz_owner';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const BASE_LOCK_MIN = 15;
const MAX_LOCK_MIN = 24 * 60;

const sha256 = (s: string) => createHash('sha256').update(s).digest();
const hashToken = (t: string) => sha256(t).toString('hex');

export function ownerConfigured(): boolean {
  return !!process.env.ADMIN_PASSWORD;
}

interface Lock {
  fails: number;
  level: number;
  until: string | null;
}

function lockMessage(until: Date): string {
  const min = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60_000));
  const when = min < 60 ? `${min} דקות` : `${Math.ceil(min / 60)} שעות`;
  return `יותר מדי ניסיונות שגויים. הכניסה נעולה לעוד ${when}.`;
}

/** Checks the password and, when it is right, starts a session and sets its cookie. */
export async function signIn(password: unknown, userAgent: string | null): Promise<void> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) throw new UserError('ממשק הניהול לא הוגדר בשרת (ADMIN_PASSWORD חסר).', 503);
  const label = deviceLabel(userAgent);

  const ok = await tx(async (client) => {
    await client.query(`insert into kv (key, value) values ('owner_lock', '{"fails":0,"level":0,"until":null}') on conflict do nothing`);
    const { rows } = await client.query(`select value from kv where key = 'owner_lock' for update`);
    const lock = rows[0].value as Lock;
    if (lock.until && new Date(lock.until) > new Date()) throw new UserError(lockMessage(new Date(lock.until)), 429);

    const given = typeof password === 'string' ? password : '';
    const right = timingSafeEqual(sha256(given), sha256(expected));
    await client.query('insert into admin_attempts (ok, device_label) values ($1, $2)', [right, label]);

    let next: Lock;
    if (right) {
      next = { fails: 0, level: 0, until: null };
    } else if (lock.fails + 1 >= MAX_FAILS) {
      const level = lock.level + 1;
      const minutes = Math.min(MAX_LOCK_MIN, BASE_LOCK_MIN * 2 ** (level - 1));
      next = { fails: 0, level, until: new Date(Date.now() + minutes * 60_000).toISOString() };
    } else {
      next = { ...lock, fails: lock.fails + 1, until: null };
    }
    await client.query(`update kv set value = $1, updated_at = now() where key = 'owner_lock'`, [JSON.stringify(next)]);
    if (!right && next.until) return { ok: false as const, message: lockMessage(new Date(next.until)) };
    const left = MAX_FAILS - next.fails;
    if (!right) return { ok: false as const, message: `הסיסמה לא נכונה. ${left === 1 ? 'נשאר ניסיון אחד' : `נשארו ${left} ניסיונות`} לפני נעילה.` };
    return { ok: true as const };
  });
  if (!ok.ok) throw new UserError(ok.message, 401);

  const token = randomBytes(32).toString('base64url');
  await query(
    `insert into admin_sessions (token_hash, device_label, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [hashToken(token), label, SESSION_DAYS],
  );
  (await cookies()).set(OWNER_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_DAYS * 86400,
  });
}

/** True when this request comes from a browser signed in to the console. */
export async function isOwner(): Promise<boolean> {
  if (!ownerConfigured()) return false;
  const token = (await cookies()).get(OWNER_COOKIE)?.value;
  if (!token || token.length > 100) return false;
  const rows = await query<{ id: number; stale: boolean }>(
    `select id, last_seen < now() - interval '5 minutes' as stale from admin_sessions
     where token_hash = $1 and not revoked and expires_at > now()`,
    [hashToken(token)],
  );
  if (!rows[0]) return false;
  if (rows[0].stale) await query('update admin_sessions set last_seen = now() where id = $1', [rows[0].id]);
  return true;
}

export async function requireOwner(): Promise<void> {
  if (!(await isOwner())) throw new UserError('צריך להיכנס לממשק הניהול', 401);
}

export async function signOut(everywhere: boolean): Promise<void> {
  const store = await cookies();
  const token = store.get(OWNER_COOKIE)?.value;
  if (everywhere) {
    await requireOwner();
    await query('update admin_sessions set revoked = true where not revoked');
    await logOwner('signOutEverywhere', null, null);
  } else if (token) {
    await query('update admin_sessions set revoked = true where token_hash = $1', [hashToken(token)]);
  }
  store.delete(OWNER_COOKIE);
}

export async function logOwner(action: string, slug: string | null, detail: string | null) {
  await query('insert into admin_audit (action, slug, detail) values ($1, $2, $3)', [action, slug, detail]);
}

/** Refuses requests that come from another site. With a SameSite=Strict cookie this is a second lock. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function securityState() {
  const [sessions, attempts, audit, lockRows] = await Promise.all([
    query<{ id: number; device_label: string | null; created_at: Date; last_seen: Date }>(
      `select id, device_label, created_at, last_seen from admin_sessions where not revoked and expires_at > now() order by last_seen desc`,
    ),
    query<{ ok: boolean; device_label: string | null; created_at: Date }>(
      'select ok, device_label, created_at from admin_attempts order by id desc limit 30',
    ),
    query<{ action: string; slug: string | null; detail: string | null; created_at: Date }>(
      'select action, slug, detail, created_at from admin_audit order by id desc limit 50',
    ),
    query<{ value: Lock }>(`select value from kv where key = 'owner_lock'`),
  ]);
  const lock = lockRows[0]?.value;
  return {
    sessions: sessions.map((s) => ({ id: s.id, device: s.device_label, createdAt: s.created_at.toISOString(), lastSeen: s.last_seen.toISOString() })),
    attempts: attempts.map((a) => ({ ok: a.ok, device: a.device_label, at: a.created_at.toISOString() })),
    audit: audit.map((a) => ({ action: a.action, slug: a.slug, detail: a.detail, at: a.created_at.toISOString() })),
    lockedUntil: lock?.until && new Date(lock.until) > new Date() ? lock.until : null,
    failsSinceLastLock: lock?.fails ?? 0,
  };
}
