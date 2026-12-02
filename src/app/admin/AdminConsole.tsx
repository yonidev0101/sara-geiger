'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TopBar } from '@/components/AppShell';
import { SiteFooter } from '@/components/SiteFooter';
import { useDialog } from '@/components/Dialog';
import { Toast, useToast } from '@/components/Sheet';
import { api, timeAgo } from '@/components/client';
import type { Analytics, OwnerCampaign } from '@/lib/analytics';
import { kindLabel, type Kind } from '@/lib/divisions';
import { Bars, Columns, Funnel } from './Charts';

type Tab = 'overview' | 'campaigns' | 'security';

export function AdminConsole() {
  const [me, setMe] = useState<{ owner: boolean; configured: boolean } | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const toast = useToast();

  const check = useCallback(() => {
    api<{ owner: boolean; configured: boolean }>('/api/owner/me')
      .then(setMe)
      .catch(() => setMe({ owner: false, configured: true }));
  }, []);
  useEffect(check, [check]);

  async function signOut() {
    await api('/api/owner/logout', {}).catch(() => {});
    setMe({ owner: false, configured: true });
  }

  if (!me) return <Shell><p className="muted" style={{ textAlign: 'center', marginTop: 60 }}>טוען…</p></Shell>;
  if (!me.owner) return <Shell><Login configured={me.configured} onDone={check} /></Shell>;

  return (
    <Shell actions={<button className="text-btn" style={{ fontSize: 14 }} onClick={signOut}>יציאה</button>}>
      <div className="seg admin-tabs" role="tablist" aria-label="אזורי הניהול">
        {([['overview', 'סקירה'], ['campaigns', 'חלוקות'], ['security', 'אבטחה']] as [Tab, string][]).map(([t, l]) => (
          <button key={t} role="tab" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>{l}</button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'campaigns' && <Campaigns toast={toast.show} />}
      {tab === 'security' && <Security toast={toast.show} onSignedOut={() => setMe({ owner: false, configured: true })} />}
      <Toast message={toast.message} />
    </Shell>
  );
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="app">
      <TopBar title="ניהול האתר" back="/" actions={actions} />
      <main className="screen no-nav admin-screen">{children}<SiteFooter privacy={false} /></main>
    </div>
  );
}

// ---------------------------------------------------------------- sign in

function Login({ configured, onDone }: { configured: boolean; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/owner/login', { password });
      setPassword('');
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'משהו השתבש');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card login-card" onSubmit={submit}>
      <div className="login-lock" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
      </div>
      <h1 className="h2" style={{ textAlign: 'center' }}>כניסה לניהול האתר</h1>
      {!configured ? (
        <p className="banner">הכניסה עוד לא הוגדרה בשרת. צריך להוסיף ב־Railway משתנה בשם ADMIN_PASSWORD.</p>
      ) : (
        <>
          <div className="field">
            <label htmlFor="pw">סיסמה</label>
            <input id="pw" className="input" type="password" autoComplete="current-password" inputMode="text" autoFocus
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <div className="error" role="alert" style={{ marginTop: 10 }}>{error}</div>}
          <button className="btn btn-block" style={{ marginTop: 14 }} disabled={busy || !password}>{busy ? 'בודק…' : 'כניסה'}</button>
          <p className="muted" style={{ fontSize: 13, margin: '12px 0 0', textAlign: 'center' }}>
            הטלפון יישאר מחובר 30 יום. אחרי 5 ניסיונות שגויים הכניסה ננעלת.
          </p>
        </>
      )}
    </form>
  );
}

// ---------------------------------------------------------------- overview (statistics)

const RANGES: [number, string][] = [[1, 'היום'], [7, '7 ימים'], [30, '30 יום'], [90, '3 חודשים'], [365, 'שנה']];
const WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const DEVICE_LABELS: Record<string, string> = { mobile: 'טלפון', desktop: 'מחשב', tablet: 'טאבלט' };

function Overview() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api<Analytics>(`/api/owner/analytics?days=${days}`)
      .then((d) => { setData(d); setError(''); })
      .catch((err) => setError(err instanceof Error ? err.message : 'משהו השתבש'));
  }, [days]);
  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const periodName = days === 1 ? 'אתמול' : 'התקופה הקודמת';

  return (
    <>
      <div className="admin-toolbar">
        <div className="pills" role="group" aria-label="טווח זמן">
          {RANGES.map(([d, l]) => <button key={d} className="pill" aria-pressed={days === d} onClick={() => setDays(d)}>{l}</button>)}
        </div>
        {data && <span className="live"><i aria-hidden="true" />{data.live} באתר עכשיו</span>}
      </div>
      {error && <div className="banner" role="alert">{error}</div>}
      {!data ? (
        <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>טוען נתונים…</p>
      ) : (
        <>
          <div className="section-label"><span>המלצות</span></div>
          <div className="recs">
            {data.recommendations.map((r, i) => (
              <div key={i} className={`rec ${r.tone}`}>
                <span className="rec-tag">{r.tone === 'act' ? 'כדאי לטפל' : r.tone === 'good' ? 'יפה' : 'לידיעה'}</span>
                <p>{r.text}</p>
              </div>
            ))}
          </div>

          <div className="section-label"><span>במספרים</span><span>לעומת {periodName}</span></div>
          <div className="tiles">
            <Tile label="מבקרים" k={data.kpis.visitors} />
            <Tile label="צפיות בדפים" k={data.kpis.views} />
            <Tile label="ביקורים" k={data.kpis.sessions} />
            <Tile label="מבקרים חדשים" k={data.kpis.newVisitors} />
            <Tile label="חזרו ביותר מיום אחד" k={data.kpis.returning} />
            <Tile label="לקחו פרקים (אנשים)" k={data.kpis.takers} />
            <Tile label="פרקים שנלקחו" k={data.kpis.taken} />
            <Tile label="פרקים שנקראו" k={data.kpis.readings} />
            <Tile label="ספרים שהושלמו" k={data.kpis.books} />
            <Tile label="חלוקות חדשות" k={data.kpis.campaigns} />
            <Tile label="שיתופים" k={data.kpis.shares} />
            <Tile label="התקנות למסך הבית" k={data.kpis.installs} />
          </div>

          {data.days > 1 && (
            <>
              <div className="section-label"><span>מבקרים ביום</span></div>
              <div className="card">
                <Columns label="מבקרים ביום" tickEvery={Math.ceil(data.daily.length / 8)}
                  data={data.daily.map((d) => ({ key: d.day, label: shortDate(d.day), value: d.visitors }))} />
              </div>
              <div className="section-label"><span>פרקים שנקראו ביום</span></div>
              <div className="card">
                <Columns label="פרקים שנקראו ביום" color="var(--gold)" tickEvery={Math.ceil(data.daily.length / 8)}
                  data={data.daily.map((d) => ({ key: d.day, label: shortDate(d.day), value: d.readings }))} />
              </div>
              <details className="table-view">
                <summary>הצגה כטבלה</summary>
                <table>
                  <thead><tr><th>יום</th><th>מבקרים</th><th>צפיות</th><th>נלקחו</th><th>נקראו</th></tr></thead>
                  <tbody>
                    {[...data.daily].reverse().map((d) => (
                      <tr key={d.day}><td>{shortDate(d.day)}</td><td>{d.visitors}</td><td>{d.views}</td><td>{d.taken}</td><td>{d.readings}</td></tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}

          <div className="section-label"><span>מהכניסה ועד הקריאה</span></div>
          <div className="card">
            <Funnel steps={data.funnel} />
          </div>

          <div className="two-col">
            <div>
              <div className="section-label"><span>מאיפה מגיעים</span></div>
              <div className="card"><Bars rows={data.sources.map((s) => ({ key: s.key, label: s.label, value: s.n }))} unit="כניסות" /></div>
            </div>
            <div>
              <div className="section-label"><span>הדפים הנצפים</span></div>
              <div className="card">
                <Bars color="var(--gold)" rows={data.pages.slice(0, 8).map((p) => ({ key: p.key, label: p.label, value: p.n, note: `${p.visitors} מבקרים` }))} unit="צפיות" />
              </div>
            </div>
          </div>

          <div className="two-col">
            <div>
              <div className="section-label"><span>שעות ביום</span></div>
              <div className="card">
                <Columns label="צפיות לפי שעה" height={110} tickEvery={3}
                  data={data.hours.map((n, h) => ({ key: String(h), label: `${h}:00`, value: n }))} />
              </div>
            </div>
            <div>
              <div className="section-label"><span>ימים בשבוע</span></div>
              <div className="card">
                <Columns label="צפיות לפי יום בשבוע" height={110}
                  data={data.weekdays.map((n, d) => ({ key: String(d), label: WEEKDAYS[d], value: n }))} />
              </div>
            </div>
          </div>

          <div className="section-label"><span>מכשירים</span><span>{data.standalonePct}% מהאתר המותקן</span></div>
          <div className="three-col">
            <div className="card"><h3 className="mini-h">סוג</h3><Bars rows={data.devices.map((d) => ({ key: d.key, label: DEVICE_LABELS[d.key] ?? d.key, value: d.n }))} /></div>
            <div className="card"><h3 className="mini-h">מערכת</h3><Bars rows={data.os.map((d) => ({ key: d.key, label: d.key, value: d.n }))} /></div>
            <div className="card"><h3 className="mini-h">דפדפן</h3><Bars rows={data.browsers.map((d) => ({ key: d.key, label: d.key, value: d.n }))} /></div>
          </div>

          <div className="section-label"><span>קריאה</span></div>
          <div className="tiles">
            <div className="tile"><span className="tile-label">זמן חציוני מלקיחה לקריאה</span><b>{data.reading.medianHours === null ? '—' : hoursText(data.reading.medianHours)}</b></div>
            <div className="tile"><span className="tile-label">פרקים לקורא בממוצע</span><b>{data.reading.perReader ?? '—'}</b></div>
            <div className="tile"><span className="tile-label">נמצאים עכשיו בקריאה</span><b>{data.reading.partsInProgress.toLocaleString('he-IL')}</b></div>
          </div>

          <div className="section-label"><span>החלוקות בתקופה</span></div>
          <div className="list">
            {data.campaigns.length === 0 && <div className="empty" style={{ border: 0 }}>אין חלוקות.</div>}
            {data.campaigns.slice(0, 20).map((c) => (
              <Link key={c.slug} href={`/c/${c.slug}/manage`} className="list-row camp-stat">
                <span className="grow">
                  <span className="title" style={{ display: 'block' }}>{c.title}</span>
                  <span className="sub">
                    {c.visitors} מבקרים · {c.readings} נקראו · {c.read}/{c.total} בסבב הנוכחי
                    {c.stale > 0 && <b style={{ color: 'var(--danger)' }}> · {c.stale} תקועים מעל שבוע</b>}
                    {c.status === 'closed' && ' · סגורה'}{!c.isPublic && ' · פרטית'}
                  </span>
                  <span className="progress" style={{ marginTop: 8 }} aria-hidden="true">
                    <span className="read" style={{ width: `${c.total ? (c.read / c.total) * 100 : 0}%` }} />
                    <span className="taken" style={{ width: `${c.total ? (c.taken / c.total) * 100 : 0}%` }} />
                  </span>
                </span>
                <span className="when">{c.lastActivity ? timeAgo(c.lastActivity) : 'ללא פעילות'}</span>
              </Link>
            ))}
          </div>

          <div className="tally" style={{ marginTop: 24 }}>
            מאז ההתחלה: <b>{data.totals.visitors.toLocaleString('he-IL')}</b> מבקרים · <b>{data.totals.readings.toLocaleString('he-IL')}</b> פרקים נקראו ·{' '}
            <b>{data.totals.books}</b> ספרים הושלמו · <b>{data.totals.campaigns}</b> חלוקות{data.totals.deleted ? ` (ועוד ${data.totals.deleted} מחוקות)` : ''}
          </div>
          <p className="muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 8 }}>
            הכניסות נספרות מרגע שהגרסה הזאת עלתה לאתר. הכניסות שלך מהטלפון המחובר לא נספרות.
          </p>
        </>
      )}
    </>
  );
}

function Tile({ label, k }: { label: string; k: { now: number; before: number } }) {
  const diff = k.now - k.before;
  const pct = k.before ? Math.round((diff / k.before) * 100) : null;
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <b>{k.now.toLocaleString('he-IL')}</b>
      <span className={`delta ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}`}>
        {diff === 0 ? 'ללא שינוי' : `${diff > 0 ? '▲' : '▼'} ${pct === null ? Math.abs(diff) : `${Math.abs(pct)}%`}`}
      </span>
    </div>
  );
}

function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${Number(d)}.${Number(m)}`;
}

function hoursText(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} דקות`;
  if (h < 48) return `${Math.round(h)} שעות`;
  return `${Math.round(h / 24)} ימים`;
}

// ---------------------------------------------------------------- campaigns

type Filter = 'all' | 'active' | 'closed' | 'private' | 'deleted';
const FILTERS: [Filter, string][] = [['all', 'הכל'], ['active', 'פעילות'], ['closed', 'סגורות'], ['private', 'לא בדף הבית'], ['deleted', 'מחוקות']];

function Campaigns({ toast }: { toast: (m: string) => void }) {
  const [list, setList] = useState<OwnerCampaign[] | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const dialog = useDialog();

  const load = useCallback(() => {
    api<{ campaigns: OwnerCampaign[] }>('/api/owner/campaigns').then((r) => setList(r.campaigns)).catch(() => setList([]));
  }, []);

  async function remove(c: OwnerCampaign) {
    const ok = await dialog.confirm({
      tone: 'danger',
      icon: 'trash',
      title: 'למחוק את החלוקה?',
      body: <>״{c.title}״ תיעלם מהאתר ומהרשימות.</>,
      points: [`${c.participants} משתתפים · ${c.read} מתוך ${c.total} נקראו`, 'הנתונים נשמרים, ואפשר לשחזר מכאן'],
      confirmLabel: 'מחיקה',
    });
    if (ok) await act(c.slug, 'delete', {}, 'החלוקה נמחקה');
  }

  async function restore(c: OwnerCampaign) {
    const ok = await dialog.confirm({
      icon: 'restore',
      title: 'לשחזר את החלוקה?',
      body: <>״{c.title}״ תחזור לאתר בדיוק כמו שהייתה, והקישור שלה יעבוד שוב.</>,
      confirmLabel: 'שחזור',
    });
    if (ok) await act(c.slug, 'restore', {}, 'החלוקה שוחזרה');
  }
  useEffect(load, [load]);

  async function act(slug: string, action: string, extra: Record<string, unknown>, done: string) {
    try {
      await api(`/api/c/${slug}/admin`, { action, ...extra });
      toast(done);
      load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'משהו השתבש');
    }
  }

  const shown = useMemo(() => {
    const s = q.trim();
    return (list ?? []).filter((c) => {
      if (filter === 'deleted' ? !c.deletedAt : c.deletedAt && filter !== 'all') return false;
      if (filter === 'active' && c.status !== 'active') return false;
      if (filter === 'closed' && c.status !== 'closed') return false;
      if (filter === 'private' && c.isPublic) return false;
      return !s || [c.title, c.openerName, c.dedicationName, c.slug].some((v) => v?.includes(s));
    });
  }, [list, q, filter]);

  if (!list) return <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>טוען…</p>;
  const count = (f: Filter) =>
    list.filter((c) => (f === 'all' ? true : f === 'deleted' ? !!c.deletedAt : !c.deletedAt && (f === 'active' ? c.status === 'active' : f === 'closed' ? c.status === 'closed' : !c.isPublic))).length;

  return (
    <>
      <input className="input" type="search" placeholder="חיפוש לפי שם חלוקה, פותח או הקדשה" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginTop: 16 }} />
      <div className="pills" style={{ marginTop: 12 }}>
        {FILTERS.map(([f, l]) => <button key={f} className="pill" aria-pressed={filter === f} onClick={() => setFilter(f)}>{l} ({count(f)})</button>)}
      </div>
      <div className="stack" style={{ marginTop: 16, gap: 12 }}>
        {shown.length === 0 && <div className="empty">אין חלוקות כאן.</div>}
        {shown.map((c) => (
          <div key={c.slug} className={`card owner-camp ${c.deletedAt ? 'is-deleted' : ''}`}>
            <div className="spread" style={{ alignItems: 'flex-start' }}>
              <div className="grow">
                <div className="title serif" style={{ fontSize: 18 }}>{c.title}</div>
                <div className="sub">
                  {kindLabel(c.kind as Kind)}{c.copies > 1 ? ` · ${c.copies} ספרים` : ''} · {c.participants} משתתפים · {c.read}/{c.total} נקראו
                  {c.books ? ` · ${c.books} ספרים הושלמו` : ''}
                </div>
                <div className="sub">
                  {c.openerName ? `נפתחה ע״י ${c.openerName} · ` : ''}{new Date(c.createdAt).toLocaleDateString('he-IL')}
                  {c.lastActivity ? ` · פעילות אחרונה ${timeAgo(c.lastActivity)}` : ''}
                </div>
              </div>
              <div className="badges">
                {c.deletedAt ? <span className="badge danger">מחוקה</span> : c.status === 'closed' ? <span className="badge">סגורה</span> : <span className="badge ok">פעילה</span>}
                {!c.deletedAt && !c.isPublic && <span className="badge">לא בדף הבית</span>}
              </div>
            </div>
            {c.deletedAt && (
              <p className="sub" style={{ margin: '8px 0 0' }}>
                נמחקה {new Date(c.deletedAt).toLocaleDateString('he-IL')} ע״י {c.deletedBy === 'owner' ? 'מנהל האתר' : 'הפותח/ת'}
              </p>
            )}
            <div className="owner-actions">
              <Link href={`/c/${c.slug}/manage`} className="btn btn-secondary btn-sm">ניהול</Link>
              {c.deletedAt ? (
                <button className="btn btn-sm" onClick={() => void restore(c)}>שחזור</button>
              ) : (
                <>
                  <Link href={`/c/${c.slug}`} className="btn btn-ghost btn-sm">צפייה</Link>
                  <button className="btn btn-ghost btn-sm" onClick={() => act(c.slug, 'setPublic', { isPublic: !c.isPublic }, c.isPublic ? 'הוסרה מדף הבית' : 'מוצגת בדף הבית')}>
                    {c.isPublic ? 'הסתרה מדף הבית' : 'הצגה בדף הבית'}
                  </button>
                  <button className="btn btn-danger btn-sm"
                    onClick={() => void remove(c)}>
                    מחיקה
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- security

interface SecurityState {
  sessions: { id: number; device: string | null; createdAt: string; lastSeen: string }[];
  attempts: { ok: boolean; device: string | null; at: string }[];
  audit: { action: string; slug: string | null; detail: string | null; at: string }[];
  lockedUntil: string | null;
  failsSinceLastLock: number;
}

const ACTION_LABELS: Record<string, string> = {
  delete: 'מחיקת חלוקה',
  restore: 'שחזור חלוקה',
  setPublic: 'הצגה/הסתרה בדף הבית',
  settings: 'עריכת פרטים',
  addCopy: 'הוספת ספר',
  removeCopy: 'הסרת ספר',
  changeKind: 'שינוי סוג חלוקה',
  renameTaker: 'תיקון שם',
  release: 'שחרור פרק',
  markRead: 'סימון כנקרא',
  hideDedication: 'הסתרת שם',
  newRound: 'סבב חדש',
  close: 'סגירת חלוקה',
  reopen: 'פתיחה מחדש',
  signOutEverywhere: 'ניתוק כל המכשירים',
};

function Security({ toast, onSignedOut }: { toast: (m: string) => void; onSignedOut: () => void }) {
  const [s, setS] = useState<SecurityState | null>(null);
  const dialog = useDialog();
  useEffect(() => {
    api<SecurityState>('/api/owner/security').then(setS).catch(() => toast('לא הצלחנו לטעון'));
  }, [toast]);

  async function everywhere() {
    const ok = await dialog.confirm({
      tone: 'danger',
      icon: 'logout',
      title: 'לנתק את כל המכשירים?',
      body: `${s?.sessions.length ?? 0} מכשירים מחוברים, כולל זה. כדי לחזור צריך להיכנס שוב עם הסיסמה.`,
      points: ['שימושי אם טלפון אבד או אם החלפת סיסמה'],
      confirmLabel: 'ניתוק כל המכשירים',
    });
    if (!ok) return;
    await api('/api/owner/logout', { everywhere: true }).catch(() => {});
    onSignedOut();
  }

  if (!s) return <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>טוען…</p>;
  const failed24 = s.attempts.filter((a) => !a.ok && Date.now() - new Date(a.at).getTime() < 86400_000).length;
  return (
    <>
      <div className="section-label"><span>מצב</span></div>
      <div className={`banner ${s.lockedUntil || failed24 >= 5 ? 'warn' : ''}`}>
        {s.lockedUntil
          ? `הכניסה נעולה עכשיו עד ${new Date(s.lockedUntil).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} בגלל ניסיונות שגויים. המכשירים המחוברים ממשיכים לעבוד.`
          : failed24
            ? `${failed24} ניסיונות כניסה שגויים ב־24 השעות האחרונות.${failed24 >= 5 ? ' אם זה לא היית אתה, כדאי להחליף את הסיסמה ב־Railway.' : ''}`
            : 'אין ניסיונות כניסה שגויים ב־24 השעות האחרונות.'}
      </div>

      <div className="section-label"><span>מכשירים מחוברים ({s.sessions.length})</span></div>
      <div className="list">
        {s.sessions.map((x) => (
          <div key={x.id} className="list-row" style={{ minHeight: 56 }}>
            <span className="grow">
              <span className="title" style={{ display: 'block' }}>{x.device ?? 'מכשיר'}</span>
              <span className="sub">התחבר {new Date(x.createdAt).toLocaleDateString('he-IL')} · פעיל {timeAgo(x.lastSeen)}</span>
            </span>
          </div>
        ))}
      </div>
      <button className="btn btn-danger btn-block" style={{ marginTop: 12 }} onClick={everywhere}>ניתוק כל המכשירים</button>

      <div className="section-label"><span>ניסיונות כניסה אחרונים</span></div>
      <div className="list">
        {s.attempts.length === 0 && <div className="empty" style={{ border: 0 }}>אין.</div>}
        {s.attempts.map((a, i) => (
          <div key={i} className="log-row">
            <span className={`dot ${a.ok ? 'ok' : 'bad'}`} aria-hidden="true" />
            <span className="grow">{a.ok ? 'כניסה מוצלחת' : 'סיסמה שגויה'} · {a.device ?? ''}</span>
            <time className="when">{timeAgo(a.at)}</time>
          </div>
        ))}
      </div>

      <div className="section-label"><span>יומן פעולות</span></div>
      <div className="list">
        {s.audit.length === 0 && <div className="empty" style={{ border: 0 }}>עדיין לא בוצעו פעולות מכאן.</div>}
        {s.audit.map((a, i) => (
          <div key={i} className="log-row">
            <span className="grow">
              {ACTION_LABELS[a.action] ?? a.action}
              {a.slug && <> · <Link href={`/c/${a.slug}/manage`} className="link">{a.slug}</Link></>}
              {a.detail ? ` · ${a.detail}` : ''}
            </span>
            <time className="when">{timeAgo(a.at)}</time>
          </div>
        ))}
      </div>

      <div className="section-label"><span>איך הממשק מוגן</span></div>
      <div className="card doc" style={{ fontSize: 14 }}>
        <ul style={{ margin: 0 }}>
          <li>הסיסמה שמורה רק בהגדרות השרת ב־Railway, ולא בקוד או ב־GitHub.</li>
          <li>אחרי כניסה הטלפון מקבל מפתח אקראי בעוגייה מוגנת שסקריפטים לא יכולים לקרוא ואתרים אחרים לא יכולים לשלוח. בשרת נשמר רק טביעת אצבע שלו.</li>
          <li>אחרי 5 טעויות הכניסה ננעלת ל־15 דקות, וכל נעילה נוספת כפולה באורכה (עד יום). המכשירים המחוברים ממשיכים לעבוד.</li>
          <li>כל כניסה וכל פעולה נרשמות כאן.</li>
          <li>להחלפת סיסמה: משנים את ADMIN_PASSWORD ב־Railway, ואז ״ניתוק כל המכשירים״.</li>
        </ul>
      </div>
    </>
  );
}
