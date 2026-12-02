import { query } from './db';
import { classifyPath, classifySource, PAGE_LABELS, SOURCE_LABELS, type PageKind } from './traffic';
import { parseUa } from './ua';

// Site statistics, kept in our own database. No IP address, no cookie, no outside service:
// each visit carries the random id the browser already keeps for taking chapters, the page,
// where the visit came from, and the kind of device.

const TZ = 'Asia/Jerusalem';
const KEEP_DAYS = 400;

const EVENTS = new Set(['share', 'install', 'copy-link', 'wa-list']);

export interface HitInput {
  visitor?: unknown;
  path?: unknown;
  referrer?: unknown;
  tag?: unknown;
  entry?: unknown;
  standalone?: unknown;
  event?: unknown;
}

export async function recordHit(input: HitInput, ua: string | null, ownHost: string | null): Promise<void> {
  const info = parseUa(ua);
  if (info.bot) return;
  const visitor = typeof input.visitor === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(input.visitor) ? input.visitor : null;
  const path = typeof input.path === 'string' ? input.path.split('?')[0].slice(0, 200) : '/';
  if (path.startsWith('/admin')) return;
  const { page, slug } = classifyPath(path);
  const standalone = input.standalone === true;
  const isEvent = typeof input.event === 'string' && EVENTS.has(input.event);
  const entry = !isEvent && input.entry === true;
  const source = entry
    ? classifySource(
        typeof input.tag === 'string' ? input.tag.slice(0, 40) : null,
        typeof input.referrer === 'string' ? input.referrer.slice(0, 300) : null,
        ua ?? '',
        standalone,
        ownHost,
      )
    : null;
  await query(
    `insert into hits (visitor, type, name, path, page, campaign_slug, source, device, os, browser, standalone)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [visitor, isEvent ? 'event' : 'view', isEvent ? input.event : entry ? 'entry' : null, path, page, slug, source, info.device, info.os, info.browser, standalone],
  );
  // Now and then, drop raw visits older than about a year (the privacy page promises this).
  if (Math.random() < 0.002) await query(`delete from hits where at < now() - make_interval(days => $1::int)`, [KEEP_DAYS]);
}

// ---------------------------------------------------------------- the dashboard

type N = number;

export interface Analytics {
  days: number;
  live: N;
  kpis: Record<'visitors' | 'views' | 'sessions' | 'newVisitors' | 'returning' | 'takers' | 'taken' | 'readings' | 'books' | 'campaigns' | 'shares' | 'installs', { now: N; before: N }>;
  daily: { day: string; visitors: N; views: N; readings: N; taken: N }[];
  sources: { key: string; label: string; n: N }[];
  pages: { key: string; label: string; n: N; visitors: N }[];
  devices: { key: string; n: N }[];
  os: { key: string; n: N }[];
  browsers: { key: string; n: N }[];
  standalonePct: N;
  hours: N[];
  weekdays: N[];
  funnel: { label: string; n: N }[];
  reading: { medianHours: N | null; perReader: N | null; partsInProgress: N };
  campaigns: {
    slug: string;
    title: string;
    status: string;
    isPublic: boolean;
    visitors: N;
    readings: N;
    total: N;
    read: N;
    taken: N;
    free: N;
    stale: N;
    lastActivity: string | null;
    createdAt: string;
  }[];
  totals: { visitors: N; readings: N; books: N; campaigns: N; deleted: N };
  recommendations: { tone: 'good' | 'act' | 'info'; text: string }[];
}

function clampDays(d: unknown): number {
  const n = Number(d);
  return [1, 7, 30, 90, 365].includes(n) ? n : 30;
}

export async function getAnalytics(daysInput: unknown): Promise<Analytics> {
  const days = clampDays(daysInput);
  const p = [days];
  // "now" is the last `days` days; "before" is the same length right before it, for comparison.
  const R = `at >= now() - make_interval(days => $1::int)`;
  const B = `at >= now() - make_interval(days => $1::int * 2) and at < now() - make_interval(days => $1::int)`;
  const rA = (col: string) => `${col} >= now() - make_interval(days => $1::int)`;
  const bA = (col: string) => `${col} >= now() - make_interval(days => $1::int * 2) and ${col} < now() - make_interval(days => $1::int)`;

  const [kpiRow] = await query<Record<string, N>>(
    `select
      (select count(distinct visitor) from hits where type = 'view' and ${R})::int as visitors_now,
      (select count(distinct visitor) from hits where type = 'view' and ${B})::int as visitors_before,
      (select count(*) from hits where type = 'view' and ${R})::int as views_now,
      (select count(*) from hits where type = 'view' and ${B})::int as views_before,
      (select count(*) from hits where name = 'entry' and ${R})::int as sessions_now,
      (select count(*) from hits where name = 'entry' and ${B})::int as sessions_before,
      (select count(*) from (select visitor from hits where visitor is not null group by visitor having min(at) >= now() - make_interval(days => $1::int)) x)::int as new_now,
      (select count(*) from (select visitor from hits where visitor is not null group by visitor
          having min(at) >= now() - make_interval(days => $1::int * 2) and min(at) < now() - make_interval(days => $1::int)) x)::int as new_before,
      (select count(*) from (select visitor from hits where type = 'view' and visitor is not null and ${R}
          group by visitor having count(distinct (at at time zone '${TZ}')::date) > 1) x)::int as returning_now,
      (select count(*) from (select visitor from hits where type = 'view' and visitor is not null and ${B}
          group by visitor having count(distinct (at at time zone '${TZ}')::date) > 1) x)::int as returning_before,
      (select count(distinct device) from activity where kind = 'take' and ${rA('created_at')})::int as takers_now,
      (select count(distinct device) from activity where kind = 'take' and ${bA('created_at')})::int as takers_before,
      (select coalesce(sum(count), 0) from activity where kind = 'take' and ${rA('created_at')})::int as taken_now,
      (select coalesce(sum(count), 0) from activity where kind = 'take' and ${bA('created_at')})::int as taken_before,
      (select count(*) from readings where ${rA('created_at')})::int as readings_now,
      (select count(*) from readings where ${bA('created_at')})::int as readings_before,
      (select coalesce(sum(c.copies), 0) from activity a join campaigns c on c.id = a.campaign_id where a.kind = 'complete' and ${rA('a.created_at')})::int as books_now,
      (select coalesce(sum(c.copies), 0) from activity a join campaigns c on c.id = a.campaign_id where a.kind = 'complete' and ${bA('a.created_at')})::int as books_before,
      (select count(*) from campaigns where ${rA('created_at')})::int as campaigns_now,
      (select count(*) from campaigns where ${bA('created_at')})::int as campaigns_before,
      (select count(*) from hits where type = 'event' and name in ('share', 'wa-list', 'copy-link') and ${R})::int as shares_now,
      (select count(*) from hits where type = 'event' and name in ('share', 'wa-list', 'copy-link') and ${B})::int as shares_before,
      (select count(*) from hits where type = 'event' and name = 'install' and ${R})::int as installs_now,
      (select count(*) from hits where type = 'event' and name = 'install' and ${B})::int as installs_before,
      (select count(distinct visitor) from hits where at > now() - interval '5 minutes')::int as live`,
    p,
  );
  const k = (name: string) => ({ now: kpiRow[`${name}_now`] ?? 0, before: kpiRow[`${name}_before`] ?? 0 });

  const daily = await query<{ day: string; visitors: N; views: N; readings: N; taken: N }>(
    `with d as (
       select generate_series((now() at time zone '${TZ}')::date - ($1::int - 1), (now() at time zone '${TZ}')::date, interval '1 day')::date as day
     )
     select to_char(d.day, 'YYYY-MM-DD') as day,
       coalesce(h.visitors, 0)::int as visitors, coalesce(h.views, 0)::int as views,
       coalesce(r.n, 0)::int as readings, coalesce(t.n, 0)::int as taken
     from d
     left join (select (at at time zone '${TZ}')::date as day, count(distinct visitor) as visitors, count(*) as views
                from hits where type = 'view' and ${R} group by 1) h on h.day = d.day
     left join (select (created_at at time zone '${TZ}')::date as day, count(*) as n from readings where ${rA('created_at')} group by 1) r on r.day = d.day
     left join (select (created_at at time zone '${TZ}')::date as day, sum(count) as n from activity where kind = 'take' and ${rA('created_at')} group by 1) t on t.day = d.day
     order by d.day`,
    p,
  );

  const sources = await query<{ key: string; n: N }>(
    `select coalesce(source, 'direct') as key, count(*)::int as n from hits where name = 'entry' and ${R} group by 1 order by 2 desc`,
    p,
  );
  const pages = await query<{ key: string; n: N; visitors: N }>(
    `select page as key, count(*)::int as n, count(distinct visitor)::int as visitors from hits where type = 'view' and ${R} group by 1 order by 2 desc`,
    p,
  );
  const byVisitor = (col: string) =>
    query<{ key: string; n: N }>(
      `select ${col} as key, count(distinct visitor)::int as n from hits where type = 'view' and ${R} group by 1 order by 2 desc limit 8`,
      p,
    );
  const [devices, os, browsers] = await Promise.all([byVisitor('device'), byVisitor('os'), byVisitor('browser')]);
  const [{ standalone_pct }] = await query<{ standalone_pct: N }>(
    `select coalesce(round(100.0 * count(distinct visitor) filter (where standalone) / nullif(count(distinct visitor), 0)), 0)::int as standalone_pct
     from hits where type = 'view' and ${R}`,
    p,
  );

  const hourRows = await query<{ h: N; n: N }>(
    `select extract(hour from at at time zone '${TZ}')::int as h, count(*)::int as n from hits where type = 'view' and ${R} group by 1`,
    p,
  );
  const dowRows = await query<{ d: N; n: N }>(
    `select extract(dow from at at time zone '${TZ}')::int as d, count(*)::int as n from hits where type = 'view' and ${R} group by 1`,
    p,
  );
  const hours = Array.from({ length: 24 }, (_, h) => hourRows.find((r) => r.h === h)?.n ?? 0);
  const weekdays = Array.from({ length: 7 }, (_, d) => dowRows.find((r) => r.d === d)?.n ?? 0);

  const [f] = await query<{ visitors: N; campaign: N; took: N; read: N }>(
    `with v as (select distinct visitor from hits where type = 'view' and visitor is not null and ${R}),
          c as (select distinct visitor from hits where type = 'view' and visitor is not null and campaign_slug is not null and ${R}),
          t as (select distinct device from activity where kind = 'take' and device is not null and ${rA('created_at')}),
          r as (select distinct reader_device from readings where reader_device is not null and ${rA('created_at')})
     select (select count(*) from v)::int as visitors,
            (select count(*) from c)::int as campaign,
            (select count(*) from t)::int as took,
            (select count(*) from r)::int as read`,
    p,
  );

  const [rd] = await query<{ median_hours: N | null; per_reader: N | null; in_progress: N }>(
    `select
       (select round((percentile_cont(0.5) within group (order by extract(epoch from read_at - taken_at)) / 3600)::numeric, 1)
          from units where read_at is not null and taken_at is not null and ${rA('read_at')})::float as median_hours,
       (select round(count(*)::numeric / nullif(count(distinct reader_device), 0), 1) from readings where ${rA('created_at')})::float as per_reader,
       (select count(*) from units u join campaigns c on c.id = u.campaign_id where u.status = 'taken' and c.deleted_at is null)::int as in_progress`,
    p,
  );

  const campaigns = await query<{
    slug: string; title: string; status: string; is_public: boolean; visitors: N; readings: N; total: N; read: N; taken: N; free: N;
    stale: N; last_activity: Date | null; created_at: Date;
  }>(
    `select c.slug, c.title, c.status, c.is_public, c.created_at,
       (select count(distinct visitor) from hits h where h.campaign_slug = c.slug and h.type = 'view' and ${rA('h.at')})::int as visitors,
       (select count(*) from readings r where r.campaign_id = c.id and ${rA('r.created_at')})::int as readings,
       (select max(created_at) from activity a where a.campaign_id = c.id) as last_activity,
       count(u.id)::int as total,
       count(u.id) filter (where u.status = 'read')::int as read,
       count(u.id) filter (where u.status = 'taken')::int as taken,
       count(u.id) filter (where u.status = 'free')::int as free,
       count(u.id) filter (where u.status = 'taken' and u.taken_at < now() - interval '7 days')::int as stale
     from campaigns c left join units u on u.campaign_id = c.id
     where c.deleted_at is null
     group by c.id
     order by visitors desc, last_activity desc nulls last
     limit 60`,
    p,
  );

  const [totals] = await query<{ visitors: N; readings: N; books: N; campaigns: N; deleted: N }>(
    `select (select count(distinct visitor) from hits)::int as visitors,
            (select count(*) from readings)::int as readings,
            (select coalesce(sum(completed_rounds), 0) from campaigns)::int as books,
            (select count(*) from campaigns where deleted_at is null)::int as campaigns,
            (select count(*) from campaigns where deleted_at is not null)::int as deleted`,
  );

  const result: Analytics = {
    days,
    live: kpiRow.live ?? 0,
    kpis: {
      visitors: k('visitors'),
      views: k('views'),
      sessions: k('sessions'),
      newVisitors: k('new'),
      returning: k('returning'),
      takers: k('takers'),
      taken: k('taken'),
      readings: k('readings'),
      books: k('books'),
      campaigns: k('campaigns'),
      shares: k('shares'),
      installs: k('installs'),
    },
    daily,
    sources: sources.map((s) => ({ ...s, label: SOURCE_LABELS[s.key] ?? s.key })),
    pages: pages.map((s) => ({ ...s, label: PAGE_LABELS[s.key as PageKind] ?? s.key })),
    devices,
    os,
    browsers,
    standalonePct: standalone_pct,
    hours,
    weekdays,
    funnel: [
      { label: 'נכנסו לאתר', n: f.visitors },
      { label: 'נכנסו לחלוקה', n: f.campaign },
      { label: 'לקחו פרקים', n: f.took },
      { label: 'סימנו שקראו', n: f.read },
    ],
    reading: { medianHours: rd.median_hours, perReader: rd.per_reader, partsInProgress: rd.in_progress },
    campaigns: campaigns.map((c) => ({
      slug: c.slug,
      title: c.title,
      status: c.status,
      isPublic: c.is_public,
      visitors: c.visitors,
      readings: c.readings,
      total: c.total,
      read: c.read,
      taken: c.taken,
      free: c.free,
      stale: c.stale,
      lastActivity: c.last_activity?.toISOString() ?? null,
      createdAt: c.created_at.toISOString(),
    })),
    totals,
    recommendations: [],
  };
  result.recommendations = recommend(result);
  return result;
}

const WEEKDAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

/** Plain-language suggestions drawn from the numbers above. */
function recommend(a: Analytics): Analytics['recommendations'] {
  const out: Analytics['recommendations'] = [];
  const pct = (x: number, y: number) => (y ? Math.round((x / y) * 100) : 0);

  if (a.kpis.visitors.now === 0) {
    out.push({ tone: 'info', text: 'עדיין אין נתוני כניסות לתקופה הזאת. הנתונים נאספים מרגע שהגרסה הזאת עלתה לאתר.' });
    return out;
  }

  const stale = a.campaigns.filter((c) => c.status === 'active' && c.stale > 0);
  const staleTotal = stale.reduce((s, c) => s + c.stale, 0);
  if (staleTotal > 0) {
    const top = [...stale].sort((x, y) => y.stale - x.stale)[0];
    out.push({
      tone: 'act',
      text: `${staleTotal} פרקים נלקחו לפני יותר משבוע ועדיין לא סומנו כנקראו${stale.length > 1 ? ` ב־${stale.length} חלוקות` : ''}. הכי הרבה ב״${top.title}״ (${top.stale}). כדאי לשלוח תזכורת, או להפעיל שחרור אוטומטי בהגדרות החלוקה.`,
    });
  }

  const now = Date.now();
  const stalled = a.campaigns.filter(
    (c) => c.status === 'active' && c.free > 0 && c.read < c.total && c.lastActivity && now - new Date(c.lastActivity).getTime() > 5 * 86400_000,
  );
  for (const c of stalled.slice(0, 3)) {
    out.push({ tone: 'act', text: `״${c.title}״ לא זזה כבר ${Math.floor((now - new Date(c.lastActivity!).getTime()) / 86400_000)} ימים, ונשארו בה ${c.free} פנויים. שליחת ״רשימת הפנויים לוואטסאפ״ מהניהול שלה בדרך כלל מזיזה את זה.` });
  }

  const nearly = a.campaigns.filter((c) => c.status === 'active' && c.total > 0 && c.read / c.total >= 0.8 && c.read < c.total);
  for (const c of nearly.slice(0, 2)) {
    out.push({ tone: 'good', text: `״${c.title}״ כמעט הושלמה: ${c.read} מתוך ${c.total} נקראו. זה זמן טוב לשלוח עדכון מצב כדי לסגור את הספר.` });
  }

  const [all, inCampaign, took, read] = a.funnel.map((s) => s.n);
  if (inCampaign >= 10 && pct(took, inCampaign) < 25) {
    out.push({ tone: 'act', text: `רק ${pct(took, inCampaign)}% ממי שנכנס לחלוקה לקח פרק. אפשר לנסות לשתף קישורים לפרקים בודדים (״רשימת הפנויים לוואטסאפ״), שבהם לוקחים בלחיצה אחת.` });
  }
  if (took >= 5 && pct(read, took) < 50) {
    out.push({ tone: 'act', text: `${pct(read, took)}% ממי שלקח פרקים סימן שקרא. ייתכן שקוראים ולא מסמנים: כדאי להזכיר בקבוצה ללחוץ ״קראתי״ בסוף.` });
  }
  if (all >= 10 && pct(inCampaign, all) < 40) {
    out.push({ tone: 'info', text: `${pct(inCampaign, all)}% מהמבקרים נכנסו לחלוקה. רוב הכניסות נעצרות לפני כן, כנראה בדף הבית או בתהילים החופשי.` });
  }

  const wa = a.sources.find((s) => s.key === 'whatsapp')?.n ?? 0;
  const totalSrc = a.sources.reduce((s, x) => s + x.n, 0);
  if (totalSrc >= 10) {
    const top = a.sources[0];
    out.push({ tone: 'info', text: `${pct(top.n, totalSrc)}% מהכניסות מגיעות מ${top.label}${top.key === 'whatsapp' ? '. וואטסאפ הוא ערוץ ההפצה המרכזי, כדאי להשקיע בהודעות שם.' : wa ? `, ו־${pct(wa, totalSrc)}% מוואטסאפ.` : '.'}` });
  }

  const peakHour = a.hours.indexOf(Math.max(...a.hours));
  const peakDay = a.weekdays.indexOf(Math.max(...a.weekdays));
  if (a.kpis.views.now >= 30) {
    out.push({ tone: 'info', text: `השעה העמוסה באתר היא ${peakHour}:00, והיום העמוס הוא יום ${WEEKDAY_NAMES[peakDay]}. זה הזמן הכי טוב לשלוח הודעות ותזכורות.` });
  }

  const mobile = a.devices.find((d) => d.key === 'mobile')?.n ?? 0;
  const devTotal = a.devices.reduce((s, d) => s + d.n, 0);
  if (devTotal >= 10 && a.standalonePct < 10 && pct(mobile, devTotal) > 60) {
    out.push({ tone: 'info', text: `${pct(mobile, devTotal)}% מגיעים מהטלפון, אבל רק ${a.standalonePct}% התקינו את האתר למסך הבית. אפשר לצרף להודעות שורה שמסבירה איך מוסיפים אותו.` });
  }

  const { visitors, readings } = a.kpis;
  if (visitors.before >= 10) {
    const change = pct(visitors.now - visitors.before, visitors.before);
    if (change <= -30) out.push({ tone: 'act', text: `מספר המבקרים ירד ב־${Math.abs(change)}% לעומת התקופה הקודמת. אולי הגיע הזמן להודעה חדשה בקבוצות.` });
    if (change >= 30) out.push({ tone: 'good', text: `מספר המבקרים עלה ב־${change}% לעומת התקופה הקודמת.` });
  }
  if (readings.now > 0 && readings.now > readings.before) {
    out.push({ tone: 'good', text: `נקראו ${readings.now} פרקים בתקופה הזאת, יותר מבתקופה הקודמת (${readings.before}).` });
  }
  if (!out.length) out.push({ tone: 'good', text: 'הכל נראה תקין. אין כרגע משהו שדורש טיפול.' });
  return out;
}

/** The campaigns list for the console: every campaign, deleted ones included. */
export async function getOwnerCampaigns() {
  const rows = await query<{
    slug: string; title: string; status: string; is_public: boolean; opener_name: string | null; kind: string; copies: number;
    created_at: Date; deleted_at: Date | null; deleted_by: string | null; total: N; read: N; taken: N; participants: N; last_activity: Date | null;
    completed_rounds: N; dedication_name: string | null;
  }>(
    `select c.slug, c.title, c.status, c.is_public, c.opener_name, c.kind, c.copies, c.created_at, c.deleted_at, c.deleted_by,
       c.completed_rounds, c.dedication_name,
       count(u.id)::int as total,
       count(u.id) filter (where u.status = 'read')::int as read,
       count(u.id) filter (where u.status = 'taken')::int as taken,
       (select count(distinct device) from activity a where a.campaign_id = c.id and a.device is not null)::int as participants,
       (select max(created_at) from activity a where a.campaign_id = c.id) as last_activity
     from campaigns c left join units u on u.campaign_id = c.id
     group by c.id
     order by c.deleted_at is not null, c.created_at desc`,
  );
  return rows.map((r) => ({
    slug: r.slug,
    title: r.title,
    status: r.status,
    isPublic: r.is_public,
    openerName: r.opener_name,
    dedicationName: r.dedication_name,
    kind: r.kind,
    copies: r.copies,
    createdAt: r.created_at.toISOString(),
    deletedAt: r.deleted_at?.toISOString() ?? null,
    deletedBy: r.deleted_by,
    total: r.total,
    read: r.read,
    taken: r.taken,
    participants: r.participants,
    books: r.completed_rounds,
    lastActivity: r.last_activity?.toISOString() ?? null,
  }));
}

export type OwnerCampaign = Awaited<ReturnType<typeof getOwnerCampaigns>>[number];
