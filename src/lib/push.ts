import * as wp from 'web-push';
import { cleanDevice, UserError } from './campaigns';
import { query } from './db';
import { segmentsOf } from './divisions';
import { BETWEEN_HOURS, canSendNow, FIRST_AFTER_HOURS, MAX_REMINDERS, reminderMessage } from './remind';

// Phone notifications for people who asked to be reminded about chapters they took.
// Keys live only in Railway's variables: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.

// The package is CommonJS: depending on how the server loads it, its functions sit on the module or on .default.
const webpush: typeof wp = (wp as unknown as { default?: typeof wp }).default ?? wp;

type Globals = { __pushReady?: boolean; __pushTimer?: ReturnType<typeof setInterval> };
const g = globalThis as unknown as Globals;

export function pushPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
}

function ready(): boolean {
  if (g.__pushReady) return true;
  const pub = pushPublicKey();
  if (!pub) return false;
  const site = process.env.NEXT_PUBLIC_SITE_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'https://yonidev.dev');
  webpush.setVapidDetails(site, pub, process.env.VAPID_PRIVATE_KEY!);
  g.__pushReady = true;
  return true;
}

async function campaignId(slug: string): Promise<number> {
  const rows = await query<{ id: number }>('select id from campaigns where slug = $1 and deleted_at is null', [slug]);
  if (!rows[0]) throw new UserError('החלוקה לא נמצאה', 404);
  return rows[0].id;
}

export async function reminderStatus(slug: string, device: unknown): Promise<{ key: string | null; on: boolean }> {
  const dev = cleanDevice(device);
  const key = pushPublicKey();
  if (!dev || !key) return { key, on: false };
  const rows = await query(
    `select 1 from reminders r join campaigns c on c.id = r.campaign_id
      where c.slug = $1 and r.device = $2 and exists (select 1 from push_subs s where s.device = r.device)`,
    [slug, dev],
  );
  return { key, on: rows.length > 0 };
}

export async function turnOnReminder(slug: string, body: Record<string, unknown>): Promise<{ on: true }> {
  const dev = cleanDevice(body.device);
  if (!dev) throw new UserError('מזהה מכשיר חסר');
  if (!pushPublicKey()) throw new UserError('תזכורות לא זמינות כרגע', 503);
  const sub = body.subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | undefined;
  const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : '';
  const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh : '';
  const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth : '';
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    throw new UserError('לא הצלחנו להפעיל תזכורת בטלפון הזה');
  }
  const id = await campaignId(slug);
  await query(
    `insert into push_subs (device, endpoint, p256dh, auth) values ($1, $2, $3, $4)
     on conflict (endpoint) do update set device = excluded.device, p256dh = excluded.p256dh, auth = excluded.auth`,
    [dev, endpoint, p256dh, auth],
  );
  await query(
    `insert into reminders (device, campaign_id) values ($1, $2)
     on conflict (device, campaign_id) do update set sent_count = 0, last_sent = null`,
    [dev, id],
  );
  return { on: true };
}

export async function turnOffReminder(slug: string, device: unknown): Promise<{ on: false }> {
  const dev = cleanDevice(device);
  if (!dev) throw new UserError('מזהה מכשיר חסר');
  const id = await campaignId(slug);
  await query('delete from reminders where device = $1 and campaign_id = $2', [dev, id]);
  return { on: false };
}

interface DueRow {
  device: string;
  campaign_id: number;
  slug: string;
  title: string;
  kind: string;
  units: { id: number; label: string; detail: string; ref: string }[];
}

/** Sends the reminders that are due. Safe to call often: each reminder is claimed before it is sent. */
export async function sendDueReminders(now = new Date()): Promise<number> {
  if (!ready() || !canSendNow(now)) return 0;
  // A reminder whose chapters were all read or released has done its job.
  await query(
    `delete from reminders r where r.created_at < now() - interval '1 hour' and not exists (
       select 1 from units u where u.campaign_id = r.campaign_id and u.taker_device = r.device and u.status = 'taken')`,
  );
  const due = await query<DueRow>(
    `select r.device, r.campaign_id, c.slug, c.title, c.kind,
            json_agg(json_build_object('id', u.id, 'label', u.label, 'detail', u.detail, 'ref', u.ref) order by u.idx) as units
       from reminders r
       join campaigns c on c.id = r.campaign_id and c.deleted_at is null and c.status = 'active'
       join units u on u.campaign_id = c.id and u.taker_device = r.device and u.status = 'taken'
      where r.sent_count < $1
        and (r.last_sent is null or r.last_sent < now() - make_interval(hours => $2::int))
      group by r.device, r.campaign_id, c.slug, c.title, c.kind
     having max(greatest(u.touched_at, u.taken_at)) < now() - make_interval(hours => $3::int)`,
    [MAX_REMINDERS, BETWEEN_HOURS, FIRST_AFTER_HOURS],
  );
  let sent = 0;
  for (const row of due) {
    const claimed = await query(
      `update reminders set last_sent = now(), sent_count = sent_count + 1
        where device = $1 and campaign_id = $2 and sent_count < $3
          and (last_sent is null or last_sent < now() - make_interval(hours => $4::int))
      returning 1`,
      [row.device, row.campaign_id, MAX_REMINDERS, BETWEEN_HOURS],
    );
    if (!claimed.length) continue;
    const units = row.units.map((u) => ({
      id: u.id,
      name: /\s/.test(u.label) ? u.label : u.detail.split(' · ')[0],
      parts: segmentsOf(u.ref).length,
    }));
    const msg = reminderMessage(row.title, row.slug, units, row.kind === 'chapters');
    const payload = JSON.stringify({ ...msg, tag: `remind-${row.slug}` });
    const subs = await query<{ id: number; endpoint: string; p256dh: string; auth: string }>(
      'select id, endpoint, p256dh, auth from push_subs where device = $1',
      [row.device],
    );
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 6 * 3600 });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // The phone unsubscribed or the browser dropped the subscription.
        if (status === 404 || status === 410) await query('delete from push_subs where id = $1', [s.id]);
        else console.error('[push] send failed', status ?? (err instanceof Error ? err.message : err));
      }
    }
  }
  return sent;
}

/** Checks for due reminders every 15 minutes while the server runs. */
export function startReminderLoop() {
  if (g.__pushTimer || !pushPublicKey()) return;
  const tick = () => void sendDueReminders().catch((err) => console.error('[push] reminder run failed', err instanceof Error ? err.message : err));
  g.__pushTimer = setInterval(tick, 15 * 60_000);
  setTimeout(tick, 60_000);
}
