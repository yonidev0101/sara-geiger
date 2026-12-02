'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppFrame } from '@/components/AppShell';
import { BellIcon, CheckIcon, ChevronIcon, CopyIcon, ImageIcon, QrIcon, ShareIcon } from '@/components/Icons';
import { Ring } from '@/components/Ring';
import { useDialog } from '@/components/Dialog';
import { Toast, useToast } from '@/components/Sheet';
import { api, ApiError, remember, shareDoneImage, shareLink, subscribeLive, track } from '@/components/client';
import { dedicationLine } from '@/lib/dedication';
import { KINDS, type Kind } from '@/lib/divisions';
import { freeListMessage } from '@/lib/share';
import { site } from '@/lib/site';
import { DEDICATION_LABELS, type AdminState, type AdminUnit, type DedicationKind } from '@/lib/types';

const MAX_COPIES = 20;

export function ManageView({ slug, initialKey, created: justCreated }: { slug: string; initialKey: string; created: boolean }) {
  const router = useRouter();
  const [created, setCreated] = useState(justCreated);
  const [key, setKey] = useState(initialKey);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AdminState | null>(null);
  const [error, setError] = useState('');
  const [origin, setOrigin] = useState('');
  const toast = useToast();
  const dialog = useDialog();

  useEffect(() => {
    setOrigin(window.location.origin);
    const k = initialKey || remember(`admin.${slug}`);
    if (k) remember(`admin.${slug}`, k);
    setKey(k);
    setReady(true);
  }, [initialKey, slug]);

  // Without a key the server may still let the site owner in (signed in to the console).
  const load = useCallback(async () => {
    try {
      setState(await api<AdminState>(`/api/c/${slug}/admin?key=${encodeURIComponent(key)}`));
      setError('');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 && !key ? 'no-key' : err instanceof Error ? err.message : 'משהו השתבש');
    }
  }, [key, slug]);

  useEffect(() => {
    if (!ready) return;
    void load();
    return subscribeLive(slug, () => void load());
  }, [ready, slug, load]);

  async function run(action: string, extra: Record<string, unknown> = {}, done?: string): Promise<boolean> {
    try {
      await api(`/api/c/${slug}/admin`, { key, action, ...extra });
      if (done) toast.show(done);
      await load();
      return true;
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'משהו השתבש');
      return false;
    }
  }

  async function remove() {
    const sure = await dialog.confirm({
      tone: 'danger',
      icon: 'trash',
      title: 'למחוק את החלוקה?',
      body: <>״{state?.campaign.title}״ תיעלם מהאתר ומהרשימות.</>,
      points: ['מי שייכנס לקישור יראה שהחלוקה הסתיימה', 'כל הקריאות והשמות נשמרים, ואפשר לשחזר'],
      confirmLabel: 'מחיקת החלוקה',
    });
    if (!sure) return;
    if (await run('delete', {}, 'החלוקה נמחקה')) {
      if (!state?.owner) router.replace(`/c/${slug}/removed`);
    }
  }

  async function addBook() {
    if (!state) return;
    const next = state.campaign.copies + 1;
    const ok = await dialog.confirm({
      icon: 'book-plus',
      badge: String(next),
      title: `להוסיף ספר תהילים ${next}?`,
      body: 'ספר שלם נוסף ייפתח בלשונית משלו, וכל הפרקים בו יהיו פנויים.',
      points: ['מה שכבר נלקח ונקרא לא משתנה', 'אפשר להוריד אותו כל עוד אף אחד לא לקח ממנו'],
      confirmLabel: `הוספת ספר ${next}`,
    });
    if (ok) await run('addCopy', {}, `ספר תהילים ${next} נוסף`);
  }

  async function removeBook() {
    if (!state) return;
    const n = state.campaign.copies;
    const ok = await dialog.confirm({
      icon: 'book-minus',
      badge: String(n),
      title: `להוריד את ספר ${n}?`,
      body: 'אף אחד עוד לא לקח ממנו פרקים, אז שום קריאה לא תאבד.',
      confirmLabel: `הורדת ספר ${n}`,
    });
    if (ok) await run('removeCopy', {}, `ספר ${n} הוסר`);
  }

  async function newRound() {
    const ok = await dialog.confirm({
      tone: 'danger',
      icon: 'refresh',
      title: 'להתחיל סבב חדש?',
      body: 'כל הפרקים יחזרו להיות פנויים, וכולם יוכלו לקחת מההתחלה.',
      points: ['מי שבאמצע קריאה יאבד את הפרקים שלקח', 'הספרים שהושלמו נשארים בספירה'],
      confirmLabel: 'התחלת סבב חדש',
    });
    if (ok) await run('newRound', {}, 'סבב חדש התחיל');
  }

  async function closeCampaign() {
    const ok = await dialog.confirm({
      icon: 'lock',
      title: 'לסגור את החלוקה?',
      body: 'היא תישאר באתר, אבל אי אפשר יהיה לקחת פרקים חדשים. אפשר לפתוח אותה מחדש בכל רגע.',
      confirmLabel: 'סגירת החלוקה',
    });
    if (ok) await run('close', {}, 'החלוקה נסגרה');
  }

  async function releaseUnit(u: AdminUnit) {
    const ok = await dialog.confirm({
      icon: 'release',
      title: `לשחרר את ${u.parts > 1 ? u.label : u.detail}?`,
      body: <>{u.takerName ?? 'המשתתף'} לא יראה אותו יותר אצלו, והוא יחזור להיות פנוי לכולם.</>,
      confirmLabel: 'שחרור',
    });
    if (ok) await run('release', { unitIds: [u.id] }, 'שוחרר');
  }

  async function changeKind(kind: Kind, split119: boolean) {
    const label = KINDS.find((k) => k.value === kind)?.label ?? '';
    const ok = await dialog.confirm({
      icon: 'refresh',
      title: `לשנות ל״${label}״?`,
      body: 'החלוקה תיבנה מחדש לפי הסוג החדש. עוד אף אחד לא לקח, אז אף אחד לא מושפע.',
      points: ['קישורים לפרקים בודדים ששלחתם קודם יפסיקו לעבוד', 'הקישור לחלוקה עצמה נשאר אותו קישור'],
      confirmLabel: 'שינוי סוג החלוקה',
    });
    if (ok) await run('changeKind', { kind, split119 }, 'סוג החלוקה עודכן');
  }

  async function renameUnit(u: AdminUnit) {
    const name = await dialog.prompt({
      icon: 'edit',
      title: 'תיקון השם',
      body: <>השם שיופיע ליד {u.parts > 1 ? u.label : u.detail}</>,
      initial: u.takerName ?? '',
      placeholder: 'השם',
      maxLength: 60,
      confirmLabel: 'שמירה',
    });
    if (name) await run('renameTaker', { unitIds: [u.id], name }, 'השם עודכן');
  }

  const publicUrl = `${origin}/c/${slug}`;
  const adminUrl = `${origin}/c/${slug}/manage?key=${encodeURIComponent(key)}`;
  const copy = (text: string, msg: string) => navigator.clipboard?.writeText(text).then(() => toast.show(msg));

  if (ready && !state && error) {
    return (
      <AppFrame title="ניהול" back={`/c/${slug}`}>
        <div className="empty" style={{ marginTop: 24 }}>
          <span>
            {error === 'no-key'
              ? 'אפשר לנהל את החלוקה מהטלפון שבו היא נפתחה, או בעזרת קישור הניהול שהתקבל בפתיחה.'
              : error}
          </span>
          <Link href={`/c/${slug}`} className="btn">לדף החלוקה</Link>
        </div>
      </AppFrame>
    );
  }
  if (!state) {
    return <AppFrame title="ניהול" back={`/c/${slug}`}><p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>טוען…</p></AppFrame>;
  }

  const { campaign, counts } = state;
  const people = state.units.filter((u) => u.status !== 'free');
  // One row per reader, open to see their chapters: the newest readers stay on top.
  const readers = [...people.reduce((m, u) => m.set(u.takerName ?? 'משתתף', [...(m.get(u.takerName ?? 'משתתף') ?? []), u]), new Map<string, AdminUnit[]>())];
  const shareText = `${campaign.title}\nחלוקת תהילים ${dedicationLine(campaign.dedication)}. בחרו פרק והצטרפו:`;
  const deleted = state.deleted;

  return (
    <AppFrame title={created ? 'החלוקה נפתחה' : 'ניהול החלוקה'} back={state.owner ? '/admin' : `/c/${slug}`}>
      {state.owner && (
        <div className="owner-strip" role="note">
          <span>מצב מנהל האתר</span>
          <Link href="/admin">לממשק הניהול</Link>
        </div>
      )}

      {deleted && (
        <section className="card deleted-card">
          <div className="eyebrow" style={{ color: 'var(--danger)' }}>החלוקה מחוקה</div>
          <p style={{ margin: '6px 0 12px' }}>
            נמחקה {new Date(deleted.at).toLocaleDateString('he-IL')} על ידי {deleted.by === 'owner' ? 'מנהל האתר' : 'מי שפתח אותה'}.
            היא לא מופיעה באתר, ומי שנכנס לקישור רואה שהיא הסתיימה. כל הנתונים שמורים.
          </p>
          <button className="btn btn-block" onClick={() => run('restore', {}, 'החלוקה שוחזרה וחזרה לאתר')}>שחזור החלוקה</button>
        </section>
      )}

      {created ? (
        <section className="success">
          <div className="success-mark"><CheckIcon /></div>
          <h1 className="h1">החלוקה נפתחה!</h1>
          <p className="lead">עכשיו שלחו את הקישור למשפחה ולחברים</p>
          <button className="btn btn-block" style={{ marginTop: 12 }} onClick={() => shareLink(publicUrl, shareText)}><ShareIcon /> שיתוף הקישור</button>
          <button className="btn btn-secondary btn-block" onClick={() => { track({ event: 'copy-link' }); void copy(publicUrl, 'הקישור הועתק'); }}><CopyIcon /> העתקת הקישור</button>
          <Link href={`/c/${slug}`} className="btn btn-ghost btn-block">לדף החלוקה</Link>
          <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
            הניהול נשמר בטלפון הזה. בכל רגע אפשר להגיע אליו מ״הקריאה שלי״ או מכפתור המידע בדף החלוקה.
          </p>
          <button className="text-btn" onClick={() => setCreated(false)}>להגדרות וניהול</button>
        </section>
      ) : (
        <section className="card camp-head">
          <Ring read={counts.read} taken={counts.taken} total={counts.total} />
          <div className="grow">
            <h1 className="h1">{campaign.title}</h1>
            <div className="camp-meta">
              {campaign.kindLabel}{campaign.copies > 1 ? ` · ${campaign.copies} ספרים` : ''} · {counts.free} פנויים · {state.participants} משתתפים{campaign.status === 'closed' ? ' · סגורה' : ''}
            </div>
            {!deleted && <Link href={`/c/${slug}`} className="text-btn" style={{ padding: '6px 0 0', fontSize: 14, display: 'inline-block' }}>לדף החלוקה ←</Link>}
          </div>
        </section>
      )}

      {!created && !deleted && (
        <>
          <div className="section-label"><span>שיתוף</span></div>
          <div className="list">
            <button className="list-row" onClick={() => shareLink(publicUrl, shareText)}><ShareIcon /><span className="grow title">שיתוף הקישור</span></button>
            {counts.free > 0 && (
              <button className="list-row" onClick={() => { track({ event: 'wa-list' }); window.open(`https://wa.me/?text=${encodeURIComponent(freeListMessage(origin, state))}`, '_blank', 'noopener'); }}>
                <span style={{ width: 22 }} /><span className="grow"><span className="title" style={{ display: 'block' }}>רשימת הפנויים לוואטסאפ</span><span className="sub">קישור לכל פרק: לוחצים ולוקחים</span></span>
              </button>
            )}
            {counts.taken > 0 && (
              <button className="list-row" onClick={() => { track({ event: 'wa-remind' }); window.open(`https://wa.me/?text=${encodeURIComponent(remindMessage(origin, state))}`, '_blank', 'noopener'); }}>
                <BellIcon /><span className="grow"><span className="title" style={{ display: 'block' }}>תזכורת למי שעוד לא סיים</span><span className="sub">הודעה מוכנה לקבוצה, עם השמות והפרקים</span></span>
              </button>
            )}
            <button className="list-row" onClick={() => shareLink(publicUrl, statusMessage(state))}><span style={{ width: 22 }} /><span className="grow title">שליחת עדכון מצב</span></button>
            <a className="list-row" href={`/c/${slug}/print`} target="_blank" rel="noopener"><QrIcon /><span className="grow title">דף להדפסה עם קוד QR</span></a>
            {campaign.completedRounds > 0 && (
              <button className="list-row" onClick={() => void shareDoneImage(slug, `סיימנו ספר תהילים שלם ${dedicationLine(campaign.dedication)}. תודה לכל מי שקרא!`)}>
                <ImageIcon /><span className="grow title">תמונת סיום לשיתוף</span>
              </button>
            )}
            <button className="list-row" onClick={() => { track({ event: 'copy-link' }); void copy(publicUrl, 'הקישור הועתק'); }}><CopyIcon /><span className="grow title">העתקת הקישור</span></button>
          </div>
        </>
      )}

      {!created && (<>
      <div className="section-label">
        <span>מי קורא ({readers.length})</span>
        {people.length > 0 && <button className="text-btn" style={{ padding: 0, fontSize: 13 }} onClick={() => downloadCsv(campaign.title, people)}>הורדה לאקסל</button>}
      </div>
      {people.length === 0 ? (
        <div className="empty">עדיין אף אחד לא לקח. שתפו את הקישור!</div>
      ) : (
        <div className="list">
          {readers.map(([name, units]) => {
            const read = units.filter((u) => u.status === 'read').length;
            const done = read === units.length;
            return (
              <details key={name} className="reader-group">
                <summary className="person-row">
                  <span className="reader-avatar" aria-hidden="true">{name.trim().charAt(0) || '·'}</span>
                  <span className="grow">
                    <span style={{ fontWeight: 600, display: 'block' }}>{name}</span>
                    <span className="muted" style={{ fontSize: 13 }}>
                      {units.length === 1 ? (units[0].parts > 1 ? units[0].label : units[0].detail) : `${units.length} ${campaign.kind === 'chapters' ? 'פרקים' : 'חלקים'}`}
                      {units.length > 1 && ` · ${done ? 'כולם נקראו' : `${read} נקראו`}`}
                    </span>
                  </span>
                  <span className={`status-tag ${done ? 'read' : 'taken'}`}>{done ? 'סיים' : 'בקריאה'}</span>
                  <span className="chev reader-chev" aria-hidden="true"><ChevronIcon /></span>
                </summary>
                <div className="reader-units">
                  {units.map((u) => (
                    <div key={u.id} className="reader-unit">
                      <span className={`dot ${u.status === 'read' ? 'ok' : 'wait'}`} aria-hidden="true" />
                      <span className="grow">
                        {u.parts > 1 ? u.label : u.detail}
                        {u.status === 'taken' && u.parts > 1 ? ` · ${u.progress.length}/${u.parts}` : ''}
                        <span className="muted"> · {u.status === 'read' ? 'נקרא' : 'בקריאה'}</span>
                      </span>
                      {!deleted && (
                        <UnitMenu u={u} onRead={() => run('markRead', { unitIds: [u.id] }, 'סומן כנקרא')}
                          onRename={() => void renameUnit(u)}
                          onRelease={() => void releaseUnit(u)} />
                      )}
                    </div>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      )}

      {state.adminDedications.length > 0 && (
        <>
          <div className="section-label"><span>שמות נוספים</span></div>
          <div className="list">
            {state.adminDedications.map((d) => (
              <label key={d.id} className="switch-row">
                <span>
                  <span className="muted" style={{ fontSize: 12, display: 'block' }}>{DEDICATION_LABELS[d.kind]}</span>
                  <span className="serif" style={{ fontSize: 17 }}>{d.name}</span>
                </span>
                <span className="switch" title="להציג">
                  <input type="checkbox" checked={!d.hidden} disabled={!!deleted} aria-label={`להציג את ${d.name}`}
                    onChange={(e) => run('hideDedication', { dedicationId: d.id, hidden: !e.target.checked })} />
                  <span />
                </span>
              </label>
            ))}
          </div>
        </>
      )}

      {!deleted && (<>
        <div className="section-label"><span>ספרי תהילים</span></div>
        <div className="list">
          <div className="stepper">
            <span>
              <span style={{ display: 'block', fontWeight: 600 }}>{campaign.copies === 1 ? 'ספר אחד' : `${campaign.copies} ספרים`}</span>
              <span className="muted" style={{ fontSize: 13 }}>
                ספר נוסף נפתח בלשונית משלו. מה שכבר נלקח ונקרא לא משתנה.
              </span>
            </span>
            <span className="ctrl">
              <button type="button" aria-label="הוספת ספר" disabled={campaign.copies >= MAX_COPIES}
                onClick={() => void addBook()}>+</button>
              <b aria-live="polite">{campaign.copies}</b>
              <button type="button" aria-label="הסרת הספר האחרון" disabled={campaign.copies <= 1 || !state.lastCopyFree}
                title={!state.lastCopyFree ? 'מהספר האחרון כבר לקחו פרקים' : undefined}
                onClick={() => void removeBook()}>−</button>
            </span>
          </div>
        </div>

        <div className="section-label"><span>פרטי החלוקה</span></div>
        <Settings key={`${campaign.title}|${campaign.description}|${campaign.openerName}`} state={state} onSave={(v) => run('settings', v, 'נשמר')} />

        <div className="section-label"><span>סוג החלוקה</span></div>
        <KindPicker key={`${campaign.kind}|${state.split119}`} state={state} onSave={(kind, split119) => void changeKind(kind, split119)} />

        <div className="section-label"><span>עוד</span></div>
        <div className="list">
          {key && (
            <button className="list-row" onClick={() => copy(adminUrl, 'קישור הניהול הועתק. אל תשתפו אותו.')}>
              <span className="grow"><span className="title" style={{ display: 'block' }}>העתקת קישור הניהול</span><span className="sub">לניהול מטלפון אחר. פרטי, לא לשתף.</span></span>
            </button>
          )}
          <button className="list-row" onClick={() => void newRound()}>
            <span className="grow title">להתחיל סבב חדש</span>
          </button>
          {campaign.status === 'active' ? (
            <button className="list-row" onClick={() => void closeCampaign()}>
              <span className="grow"><span className="title" style={{ display: 'block' }}>סגירת החלוקה</span><span className="sub">נשארת באתר, בלי אפשרות לקחת פרקים</span></span>
            </button>
          ) : (
            <button className="list-row" onClick={() => run('reopen', {}, 'החלוקה נפתחה מחדש')}><span className="grow title">פתיחה מחדש</span></button>
          )}
          <button className="list-row" onClick={remove}>
            <span className="grow">
              <span className="title" style={{ display: 'block', color: 'var(--danger)' }}>מחיקת החלוקה</span>
              <span className="sub">נעלמת מהאתר. מי שייכנס לקישור יראה שהיא הסתיימה</span>
            </span>
          </button>
        </div>
      </>)}
      </>)}
      <Toast message={toast.message} />
    </AppFrame>
  );
}

function UnitMenu({ u, onRead, onRename, onRelease }: { u: AdminUnit; onRead: () => void; onRename: () => void; onRelease: () => void }) {
  return (
    <details className="more" style={{ position: 'relative' }}>
      <summary className="icon-btn" aria-label="פעולות">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="12" cy="19" r="1.6" /></svg>
      </summary>
      <div className="popover" style={{ top: 44, width: 180, insetInlineEnd: 0, padding: 6, gap: 0 }}>
        {u.status === 'taken' && <button className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }} onClick={onRead}>סימון כנקרא</button>}
        <button className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }} onClick={onRename}>תיקון השם</button>
        <button className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }} onClick={onRelease}>שחרור</button>
      </div>
    </details>
  );
}

function Settings({ state, onSave }: { state: AdminState; onSave: (v: Record<string, unknown>) => void }) {
  const c = state.campaign;
  const [title, setTitle] = useState(c.title);
  const [description, setDescription] = useState(c.description ?? '');
  const [openerName, setOpenerName] = useState(c.openerName ?? '');
  const [deadline, setDeadline] = useState(c.deadline ?? '');
  const [isPublic, setIsPublic] = useState(c.isPublic);
  const [autoRenew, setAutoRenew] = useState(c.autoRenew);
  const [releaseDays, setReleaseDays] = useState(c.releaseDays ? String(c.releaseDays) : '');
  const [forSara, setForSara] = useState(!c.dedication);
  const [dedicationKind, setDedicationKind] = useState<DedicationKind>(c.dedication?.kind ?? 'ilui');
  const [dedicationName, setDedicationName] = useState(c.dedication?.name ?? '');
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); onSave({
      title, description, openerName, deadline: deadline || null, isPublic, autoRenew, releaseDays: releaseDays ? Number(releaseDays) : null,
      dedicationKind, dedicationName: forSara ? '' : dedicationName,
    }); }}>
      <div className="field">
        <label htmlFor="s-title">שם החלוקה</label>
        <input id="s-title" className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="s-desc">כמה מילים למשתתפים</label>
        <textarea id="s-desc" className="input textarea" rows={3} maxLength={600} value={description}
          onChange={(e) => setDescription(e.target.value)} placeholder="יופיע בראש דף החלוקה. לא חובה." />
      </div>
      <div className="field">
        <span className="label">למי מוקדשת החלוקה</span>
        <div className="pills">
          <button type="button" className="pill" aria-pressed={forSara} onClick={() => setForSara(true)}>{site.honoree} ז״ל</button>
          {(Object.keys(DEDICATION_LABELS) as DedicationKind[]).map((k) => (
            <button type="button" key={k} className="pill" aria-pressed={!forSara && dedicationKind === k}
              onClick={() => { setForSara(false); setDedicationKind(k); }}>{DEDICATION_LABELS[k]}…</button>
          ))}
        </div>
        {!forSara && (
          <input className="input" maxLength={80} value={dedicationName} onChange={(e) => setDedicationName(e.target.value)}
            placeholder="השם" aria-label={DEDICATION_LABELS[dedicationKind]} />
        )}
      </div>
      <div className="field">
        <label htmlFor="s-opener">שם הפותח/ת</label>
        <input id="s-opener" className="input" maxLength={60} value={openerName} onChange={(e) => setOpenerName(e.target.value)} placeholder="לא חובה" />
      </div>
      <div className="field">
        <label htmlFor="s-deadline">תאריך יעד</label>
        <input id="s-deadline" type="date" className="input" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="s-release">פרק שנלקח ולא נקרא</label>
        <select id="s-release" className="input" value={releaseDays} onChange={(e) => setReleaseDays(e.target.value)}>
          <option value="">נשאר שמור</option>
          <option value="2">משתחרר אחרי יומיים</option>
          <option value="3">משתחרר אחרי 3 ימים</option>
          <option value="7">משתחרר אחרי שבוע</option>
          <option value="14">משתחרר אחרי שבועיים</option>
        </select>
      </div>
      <div style={{ margin: '12px -18px 0' }}>
        <label className="switch-row">
          <span>להציג בדף הבית</span>
          <span className="switch"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} /><span /></span>
        </label>
        <label className="switch-row">
          <span>סבב חדש אוטומטית בסיום</span>
          <span className="switch"><input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} /><span /></span>
        </label>
      </div>
      <button className="btn btn-block" style={{ marginTop: 8 }}>שמירה</button>
    </form>
  );
}

function KindPicker({ state, onSave }: { state: AdminState; onSave: (kind: Kind, split119: boolean) => void }) {
  const [kind, setKind] = useState<Kind>(state.campaign.kind);
  const [split119, setSplit119] = useState(state.split119);
  if (!state.canChangeKind) {
    return (
      <div className="card">
        <div style={{ fontWeight: 600 }}>{state.campaign.kindLabel}</div>
        <p className="muted" style={{ fontSize: 14, margin: '4px 0 0' }}>
          כבר לקחו פרקים, ולכן אי אפשר לשנות את סוג החלוקה בלי לפגוע במי שקורא. אפשר לשנות אחרי שמתחיל סבב חדש.
        </p>
      </div>
    );
  }
  const changed = kind !== state.campaign.kind || (kind === 'chapters' && split119 !== state.split119);
  return (
    <div className="card">
      <p className="muted" style={{ fontSize: 14, margin: '0 0 12px' }}>עוד אף אחד לא לקח פרק, אז אפשר לשנות.</p>
      <div className="pills">
        {KINDS.map((k) => (
          <button type="button" key={k.value} className="pill" aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>{k.label}</button>
        ))}
      </div>
      {kind === 'chapters' && (
        <label className="switch-row" style={{ margin: '8px -18px 0' }}>
          <span>לפצל את פרק קי״ט ל־22 חלקים</span>
          <span className="switch"><input type="checkbox" checked={split119} onChange={(e) => setSplit119(e.target.checked)} /><span /></span>
        </label>
      )}
      <button className="btn btn-block" style={{ marginTop: 12 }} disabled={!changed} onClick={() => onSave(kind, split119)}>שינוי סוג החלוקה</button>
    </div>
  );
}

/** A gentle WhatsApp reminder to the group: who still has what, and where to mark it. */
function remindMessage(origin: string, state: AdminState): string {
  const { campaign, units } = state;
  const byName = new Map<string, string[]>();
  for (const u of units.filter((x) => x.status === 'taken')) {
    const name = u.takerName ?? 'משתתף';
    const label = u.parts > 1 ? `${u.label} (${u.progress.length}/${u.parts})` : u.sublabel ? `${u.sublabel} ${u.label}` : u.label;
    byName.set(name, [...(byName.get(name) ?? []), label]);
  }
  const lines = [...byName].map(([name, list]) => `• ${name}: ${list.length > 8 ? `${list.slice(0, 8).join(', ')} ועוד ${list.length - 8}` : list.join(', ')}`);
  return [
    `*${campaign.title}*`,
    dedicationLine(campaign.dedication),
    '',
    'תזכורת עדינה 🙏 עוד לא סומנו כנקראו:',
    ...lines,
    '',
    'מי שכבר קרא, נשמח שיסמן ״קראתי״ בקישור:',
    `${origin}/c/${campaign.slug}`,
  ].join('\n');
}

function statusMessage(state: AdminState): string {
  const { campaign, counts } = state;
  return [
    `${campaign.title} · עדכון`,
    dedicationLine(campaign.dedication),
    '',
    `נקראו ${counts.read} מתוך ${counts.total}.`,
    counts.free ? `נשארו ${counts.free} פנויים. מי שעוד לא לקח, זה הזמן:` : 'כל החלקים נלקחו. מי שעוד לא סיים, נשמח שתסמנו ״קראתי״.',
  ].join('\n');
}

function downloadCsv(title: string, units: AdminUnit[]) {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [
    ['חלק', 'מצב', 'שם', 'התקדמות', 'נלקח', 'נקרא'],
    ...units.map((u) => [
      u.detail,
      u.status === 'read' ? 'נקרא' : 'בקריאה',
      u.takerName ?? '',
      u.status === 'read' ? `${u.parts}/${u.parts}` : `${u.progress.length}/${u.parts}`,
      u.takenAt ? new Date(u.takenAt).toLocaleString('he-IL') : '',
      u.readAt ? new Date(u.readAt).toLocaleString('he-IL') : '',
    ]),
  ];
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
