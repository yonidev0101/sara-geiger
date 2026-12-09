'use client';

import Link from 'next/link';
import { SiteFooter } from '@/components/SiteFooter';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppFrame } from '@/components/AppShell';
import { CheckIcon, CopyIcon, InfoIcon, ListIcon, QrIcon, SettingsIcon, ShareIcon } from '@/components/Icons';
import { LogoMark } from '@/components/Logo';
import { Ring } from '@/components/Ring';
import { RemindToggle } from '@/components/RemindToggle';
import { Sheet, Toast, useToast } from '@/components/Sheet';
import { api, ApiError, getDeviceId, loadDoneImage, remember, shareDoneImage, shareLink, subscribeLive, timeAgo } from '@/components/client';
import { hebNum, hebrewDate } from '@/lib/hebrew';
import { dedicationLine, dedicationParts } from '@/lib/dedication';
import { firstName } from '@/lib/letters';
import { monthDayOf, weekDayOf } from '@/lib/divisions';
import { freeListMessage } from '@/lib/share';
import { site } from '@/lib/site';
import { DEDICATION_LABELS, type CampaignState, type DedicationKind, type PublicUnit } from '@/lib/types';
import { bookHref, groupMine, partsDone, unitHref } from '@/lib/units';

type Filter = 'all' | 'free';
/** How the chapters board is arranged: by the five books, the days of the month or the days of the week. */
type Arrange = 'books' | 'month' | 'week';

export function CampaignView({ slug, initial }: { slug: string; initial: CampaignState }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [selected, setSelected] = useState<number[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [copy, setCopy] = useState(1);
  const [arrange, setArrange] = useState<Arrange>('books');
  const [sheet, setSheet] = useState<null | 'take' | 'auto' | 'info' | 'share'>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const toast = useToast();
  const fetching = useRef<Promise<void> | null>(null);
  // Live updates must never change a selection silently: the refresh reads these through refs.
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const refresh = useCallback(async () => {
    if (fetching.current) return fetching.current;
    fetching.current = (async () => {
      try {
        const next = await api<CampaignState>(`/api/c/${slug}?device=${getDeviceId()}`);
        setState(next);
        // While the confirm sheet is open its list stays as the person saw it; the server
        // refuses the whole take if any of it is gone, and the sheet then says which.
        if (sheetRef.current !== 'take') {
          const lost = next.units.filter((u) => selectedRef.current.includes(u.id) && u.status !== 'free');
          if (lost.length) {
            const ids = lost.map((u) => u.id);
            setSelected((sel) => sel.filter((id) => !ids.includes(id)));
            toastRef.current.show(`נלקח בינתיים על ידי מישהו אחר: ${lost.map(unitName).join(', ')}`);
          }
        }
      } catch {
        // keep the last state; the next event will retry
      } finally {
        fetching.current = null;
      }
    })();
    return fetching.current;
  }, [slug]);

  useEffect(() => {
    setIsAdmin(!!remember(`admin.${slug}`));
    const saved = remember('arrange');
    if (saved === 'month' || saved === 'week') setArrange(saved);
    void refresh();
    return subscribeLive(slug, (evt) => {
      if (evt.type === 'completed') setCelebrate(true);
      void refresh();
    });
  }, [slug, refresh]);

  const { campaign, units, counts } = state;
  const isChapters = campaign.kind === 'chapters';
  const one = isChapters ? 'פרק' : 'חלק';
  const many = isChapters ? 'פרקים' : 'חלקים';
  const active = campaign.status === 'active';
  const mine = units.filter((u) => u.mine);

  const copies = campaign.copies ?? 1;
  const groups = useMemo(() => {
    const visible = units.filter((u) => (copies === 1 || u.copy === copy) && (filter === 'all' || u.status === 'free'));
    const map = new Map<string, PublicUnit[]>();
    for (const u of visible) {
      const key = !isChapters || arrange === 'books' ? u.group : arrange === 'month' ? monthDayOf(u.ref) : weekDayOf(u.ref);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(u);
    }
    return [...map.entries()];
  }, [units, filter, copies, copy, isChapters, arrange]);

  function arrangeBy(next: Arrange) {
    setArrange(next);
    remember('arrange', next);
  }

  /** Selects every free chapter of a book in one tap (or clears them if they are all selected). */
  function toggleGroup(list: PublicUnit[]) {
    const free = list.filter((u) => u.status === 'free').map((u) => u.id);
    const allSelected = free.every((id) => selected.includes(id));
    setSelected((sel) => (allSelected ? sel.filter((id) => !free.includes(id)) : [...new Set([...sel, ...free])]));
  }

  function onUnit(u: PublicUnit) {
    if (u.status === 'free') {
      if (active) setSelected((sel) => (sel.includes(u.id) ? sel.filter((x) => x !== u.id) : [...sel, u.id]));
    } else if (u.mine) {
      router.push(unitHref(slug, u));
    } else {
      toast.show(`${u.detail} ${u.status === 'read' ? 'כבר נקרא' : 'בקריאה'}${u.takerName ? ` · ${u.takerName}` : ''}`);
    }
  }

  function afterTake(ids: number[]) {
    setSelected([]);
    setSheet(null);
    if (ids.length === 1) {
      const u = units.find((x) => x.id === ids[0]);
      router.push(unitHref(slug, { id: ids[0], parts: u?.parts ?? 1 }));
      return;
    }
    const taken = units.filter((u) => ids.includes(u.id));
    if (isChapters && taken.every((u) => u.group === taken[0].group && u.copy === taken[0].copy)) {
      router.push(bookHref(slug, taken[0].group, taken[0].copy));
      return;
    }
    toast.show(`${ids.length} ${many} נשמרו על שמך`);
    void refresh();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const shareText = `${campaign.title}\nחלוקת תהילים ${dedicationLine(campaign.dedication)}.\n${
    counts.free ? `נשארו ${counts.free} ${many} פנויים, בחרו ${one} והצטרפו:` : 'כל החלקים נלקחו. תודה לכולם!'
  }`;
  const share = () => shareLink(`${window.location.origin}/c/${slug}`, shareText);

  return (
    <AppFrame
      title={campaign.title}
      back="/"
      dock={active}
      actions={
        <>
          <button className="icon-btn" onClick={() => setSheet('info')} aria-label="פרטי החלוקה"><InfoIcon /></button>
          <button className="icon-btn" onClick={() => setSheet('share')} aria-label="שיתוף"><ShareIcon /></button>
        </>
      }
    >
      {campaign.dedication && (
        <section className="hero dedication-hero" aria-label="הקדשה">
          <div className="eyebrow">{dedicationParts(campaign.dedication).label}</div>
          <div className="hero-name">{campaign.dedication.name}</div>
        </section>
      )}

      <section className="card camp-head" aria-label="מצב החלוקה">
        <Ring read={counts.read} taken={counts.taken} total={counts.total} />
        <div className="grow">
          {!campaign.dedication && <div className="eyebrow">{dedicationLine(null)}</div>}
          <h1 className="h1">{campaign.title}</h1>
          <div className="camp-meta">
            {copies > 1 && `${copies} ספרי תהילים · `}
            {counts.free > 0 ? `${counts.free} ${many} פנויים` : `כל ה${many} נלקחו`}
            {state.participants > 0 && ` · ${state.participants} משתתפים`}
          </div>
          {campaign.deadline && <div className="camp-meta" suppressHydrationWarning>עד {hebrewDate(campaign.deadline)}{daysLeftText(campaign.deadline)}</div>}
        </div>
      </section>

      {campaign.description && <p className="camp-desc">{campaign.description}</p>}

      {!active && <div className="banner" style={{ marginTop: 12 }}>החלוקה סגורה כרגע.</div>}

      {mine.length > 0 && (
        <>
          <div className="section-label"><span>הקריאה שלי</span><span>{mine.filter((u) => u.status === 'read').length}/{mine.length}</span></div>
          <div className="mine-strip">
            {groupMine(mine, () => isChapters).map((e) =>
              e.type === 'unit' ? <MineCard key={e.unit.id} slug={slug} u={e.unit} /> : <BookCard key={`${e.copy}|${e.group}`} slug={slug} copies={copies} {...e} />,
            )}
          </div>
          <RemindToggle slug={slug} open={active && mine.some((u) => u.status === 'taken')} />
        </>
      )}

      <div className="section-label" style={{ marginBottom: 12 }}>
        <span>{active ? `בחרו ${many} לקריאה` : `ה${many}`}</span>
        {active && isChapters && (() => {
          const all = groups.flatMap(([, list]) => list);
          const free = all.filter((u) => u.status === 'free');
          if (free.length < 2) return null;
          const allOn = free.every((u) => selected.includes(u.id));
          return (
            <button className="text-btn" style={{ padding: 0, fontSize: 13 }} onClick={() => toggleGroup(all)}>
              {allOn ? 'ביטול הבחירה' : free.length === all.length ? 'בחירת כל התהילים' : `בחירת כל הפנויים (${free.length})`}
            </button>
          );
        })()}
      </div>
      {copies > 1 && (
        <div className="copy-tabs" role="group" aria-label="ספר תהילים">
          {Array.from({ length: copies }, (_, i) => i + 1).map((n) => {
            const list = units.filter((u) => u.copy === n);
            const pct = list.length ? Math.round((list.filter((u) => u.status === 'read').length / list.length) * 100) : 0;
            const sel = units.filter((u) => u.copy === n && selected.includes(u.id)).length;
            return (
              <button key={n} aria-pressed={copy === n} onClick={() => setCopy(n)}>
                <span>תהילים {n}</span>
                <small>{sel ? `${sel} נבחרו` : `${pct}%`}</small>
              </button>
            );
          })}
        </div>
      )}
      <div className="seg" role="group" aria-label="תצוגה">
        <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>הכל</button>
        <button aria-pressed={filter === 'free'} onClick={() => setFilter('free')}>פנויים ({counts.free})</button>
      </div>
      {isChapters && (
        <div className="seg" role="group" aria-label="סידור הפרקים לפי" style={{ marginTop: 8 }}>
          <button aria-pressed={arrange === 'books'} onClick={() => arrangeBy('books')}>ספרים</button>
          <button aria-pressed={arrange === 'month'} onClick={() => arrangeBy('month')}>ימי החודש</button>
          <button aria-pressed={arrange === 'week'} onClick={() => arrangeBy('week')}>ימי השבוע</button>
        </div>
      )}

      {groups.length === 0 ? (
        <div className="empty" style={{ marginTop: 16 }}>אין {many} פנויים כרגע.</div>
      ) : isChapters ? (
        groups.map(([group, list]) => {
          const plain = list.filter((u) => !u.sublabel);
          return (
            <div key={group}>
              <div className="group-title">
                <span>{group}</span>
                {plain.length > 0 && <span className="range">{plain.length === 1 ? plain[0].label : `${plain[0].label}–${plain[plain.length - 1].label}`}</span>}
                <span className="line" />
                {active && list.some((u) => u.status === 'free') && (
                  <button className="group-pick" onClick={() => toggleGroup(list)}
                    aria-pressed={list.filter((u) => u.status === 'free').every((u) => selected.includes(u.id))}>
                    {list.filter((u) => u.status === 'free').every((u) => selected.includes(u.id)) ? 'ביטול' : arrange === 'books' ? 'בחירת הספר' : 'בחירת היום'}
                  </button>
                )}
              </div>
              <div className="grid">
                {list.map((u) => <Cell key={u.id} u={u} selected={selected.includes(u.id)} onClick={() => onUnit(u)} />)}
              </div>
            </div>
          );
        })
      ) : (
        <div className="list" style={{ marginTop: 14 }}>
          {groups.flatMap(([, list]) => list).map((u) => (
            <PartRow key={u.id} u={u} selected={selected.includes(u.id)} onClick={() => onUnit(u)} />
          ))}
        </div>
      )}

      {isChapters && filter === 'all' && (
        <div className="legend" aria-hidden="true">
          <span><i className="swatch" style={{ background: 'var(--paper)', border: '1px solid var(--line-strong)' }} />פנוי</span>
          <span><i className="swatch" style={{ background: 'var(--sand)' }} />בקריאה</span>
          <span><i className="swatch" style={{ background: 'var(--ink)' }} />נקרא</span>
          <span><i className="swatch" style={{ background: 'var(--paper)', boxShadow: 'inset 0 0 0 2px var(--gold)' }} />שלי</span>
        </div>
      )}

      {active && (
        <div className="action-dock">
          <div className="action-dock-inner">
            {selected.length > 0 ? (
              <>
                <button className="btn grow" onClick={() => setSheet('take')}>
                  לקחת {selected.length === 1 ? `${one} אחד` : `${selected.length} ${many}`}
                </button>
                <button className="btn btn-secondary" onClick={() => setSelected([])}>ביטול</button>
              </>
            ) : (
              <button className="btn btn-block" onClick={() => setSheet('auto')} disabled={counts.free === 0}>
                {counts.free === 0 ? `כל ה${many} נלקחו` : `בחרו בשבילי`}
              </button>
            )}
          </div>
        </div>
      )}

      {(sheet === 'take' || sheet === 'auto') && (
        <TakeSheet slug={slug} units={sheet === 'take' ? units.filter((u) => selected.includes(u.id)) : undefined}
          maxFree={counts.free} one={one} many={many} onClose={() => setSheet(null)} onDone={afterTake}
          onConflict={async (msg) => { setSheet(null); setSelected([]); toast.show(msg); await refresh(); }} />
      )}
      {sheet === 'share' && <ShareSheet state={state} onLink={() => { setSheet(null); void share(); }} onDone={(msg) => { setSheet(null); toast.show(msg); }} onClose={() => setSheet(null)} />}
      {sheet === 'info' && <InfoSheet state={state} slug={slug} isAdmin={isAdmin} one={one} many={many} onClose={() => setSheet(null)} />}
      {campaign.dedication && <p className="memorial-note">{site.brandName} · לעילוי נשמת {site.honoree} ז״ל</p>}
      {celebrate && <Celebration slug={slug} dedication={dedicationLine(campaign.dedication)} books={campaign.completedRounds} onClose={() => setCelebrate(false)} />}
      <Toast message={toast.message} />
    </AppFrame>
  );
}

function MineCard({ slug, u }: { slug: string; u: PublicUnit }) {
  const done = partsDone(u);
  const read = u.status === 'read';
  return (
    <Link href={unitHref(slug, u)} className={`mine-card ${read ? 'done' : ''}`}>
      <div className="t">{u.parts > 1 ? u.label : u.detail}</div>
      <div className="s">{read ? 'נקרא, תודה!' : u.parts > 1 ? `${done} מתוך ${u.parts} פרקים` : 'ממתין לקריאה'}</div>
      {u.parts > 1 && (
        <div className="progress" aria-hidden="true"><div className="read" style={{ width: `${(done / u.parts) * 100}%` }} /></div>
      )}
    </Link>
  );
}

function BookCard({ slug, group, copy, copies, units }: { slug: string; group: string; copy: number; copies: number; units: PublicUnit[] }) {
  const read = units.filter((u) => u.status === 'read').length;
  const done = read === units.length;
  return (
    <Link href={bookHref(slug, group, copy)} className={`mine-card ${done ? 'done' : ''}`}>
      <div className="t">{copies > 1 ? `${group} · תהילים ${copy}` : group}</div>
      <div className="s">{done ? 'נקרא כולו, תודה!' : `${read} מתוך ${units.length} פרקים`}</div>
      <div className="progress" aria-hidden="true"><div className="read" style={{ width: `${(read / units.length) * 100}%` }} /></div>
    </Link>
  );
}

function Cell({ u, selected, onClick }: { u: PublicUnit; selected: boolean; onClick: () => void }) {
  const cls = [u.status !== 'free' ? u.status : '', u.mine ? 'mine' : '', selected ? 'selected' : ''].join(' ');
  const status = selected ? 'נבחר' : u.status === 'free' ? 'פנוי' : u.status === 'taken' ? 'בקריאה' : 'נקרא';
  return (
    <button className={`cell ${cls}`} onClick={onClick} aria-pressed={selected} aria-label={`${u.detail}, ${status}${u.mine ? ', שלי' : ''}`}>
      {u.sublabel && <small>{u.sublabel}</small>}
      <span>{u.label}</span>
    </button>
  );
}

function PartRow({ u, selected, onClick }: { u: PublicUnit; selected: boolean; onClick: () => void }) {
  const done = partsDone(u);
  return (
    <button className={`list-row part-row ${selected ? 'is-selected' : ''}`} onClick={onClick} aria-pressed={selected}>
      {u.status === 'free' ? (
        <span className="sel-dot" aria-hidden="true"><CheckIcon /></span>
      ) : (
        <span className="badge-num" aria-hidden="true" style={u.status === 'read' ? { background: 'var(--ink)', color: 'var(--parchment)' } : undefined}>
          {u.status === 'read' ? <CheckIcon /> : `${Math.round((done / u.parts) * 100)}%`}
        </span>
      )}
      <span className="grow">
        <span className="title" style={{ display: 'block' }}>{u.label}</span>
        <span className="sub">{u.detail}</span>
      </span>
      {u.mine ? (
        <span className="status-tag mine">שלי</span>
      ) : u.status !== 'free' ? (
        <span className={`status-tag ${u.status}`}>{u.status === 'read' ? 'נקרא' : u.takerName ?? 'בקריאה'}</span>
      ) : null}
    </button>
  );
}

/** " · עוד 12 ימים" until the target date, " · היום" on it, nothing after it. */
function daysLeftText(deadline: string): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const days = Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0) return '';
  if (days === 0) return ' · היום';
  if (days === 1) return ' · מחר';
  if (days === 2) return ' · עוד יומיים';
  return ` · עוד ${days} ימים`;
}

/** Short name of a unit for messages, e.g. "קי״ט נ׳" or "כ״ג". */
function unitName(u: PublicUnit): string {
  return u.sublabel ? `${u.sublabel} ${u.label}` : u.label;
}

function TakeSheet({ slug, units: initialUnits, maxFree, one, many, onClose, onDone, onConflict }: {
  slug: string;
  units?: PublicUnit[];
  maxFree: number;
  one: string;
  many: string;
  onClose: () => void;
  onDone: (ids: number[]) => void;
  onConflict: (msg: string) => void;
}) {
  // A copy taken when the sheet opens: live updates never shorten it behind the person's back.
  const [units, setUnits] = useState(initialUnits);
  const [notice, setNotice] = useState('');
  const auto = !units;
  const [name, setName] = useState('');
  const [count, setCount] = useState(Math.min(auto && many === 'פרקים' ? 5 : 1, maxFree) || 1);
  const [showDedication, setShowDedication] = useState(false);
  const [dedicationKind, setDedicationKind] = useState<DedicationKind>('ilui');
  const [dedicationName, setDedicationName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(remember('name'));
  }, []);

  const options = [...new Set([1, 3, 5, 10, maxFree < 10 ? maxFree : 0])].filter((n) => n > 0 && n <= maxFree).sort((a, b) => a - b);
  const n = auto ? count : units.length;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      remember('name', name.trim());
      const res = await api<{ taken: number[] }>(`/api/c/${slug}/actions`, {
        action: 'take',
        ...(auto ? { count } : { unitIds: units.map((u) => u.id) }),
        name,
        device: getDeviceId(),
        dedicationKind,
        dedicationName: showDedication ? dedicationName : '',
      });
      onDone(res.taken);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const lostIds = err.data.conflictIds as number[] | undefined;
        const rest = units && lostIds ? units.filter((u) => !lostIds.includes(u.id)) : [];
        if (units && lostIds && rest.length) {
          // Nothing was taken. Show what is gone and let the person confirm the rest themselves.
          const gone = units.filter((u) => lostIds.includes(u.id)).map(unitName).join(', ');
          setUnits(rest);
          setNotice(`${gone} נלקח/ו בינתיים על ידי מישהו אחר. אפשר לאשר את השאר.`);
          setBusy(false);
          return;
        }
        const conflicts = (err.data.conflicts as string[] | undefined)?.join(', ');
        onConflict(conflicts ? `מישהו הקדים אותך: ${conflicts}` : err.message);
      } else {
        setError(err instanceof Error ? err.message : 'משהו השתבש');
        setBusy(false);
      }
    }
  }

  return (
    <Sheet label={`לקיחת ${many}`} onClose={onClose}>
      <form onSubmit={submit} className="stack" style={{ gap: 18 }}>
        <div>
          <h2 className="sheet-title">{auto ? `כמה ${many}?` : n === 1 ? units[0].parts > 1 ? units[0].label : units[0].detail : `${n} ${many}`}</h2>
          <div className="muted" style={{ fontSize: 14 }}>
            {auto ? `נבחר בשבילך את ה${many} הפנויים הבאים` : `יישמר על שמך, ותוכלו לקרוא כאן באתר`}
          </div>
        </div>

        {auto ? (
          <div className="pills">
            {options.map((o) => (
              <button type="button" key={o} className="pill" style={{ minWidth: 56, fontSize: 16 }} aria-pressed={count === o} onClick={() => setCount(o)}>{o}</button>
            ))}
          </div>
        ) : n > 12 ? (
          <div className="banner">{summarize(units)}</div>
        ) : n > 1 ? (
          <div className="pills">
            {units.map((u) => <span key={u.id} className="chip" style={{ fontSize: 14, fontFamily: 'var(--serif)' }}>{u.sublabel ? `${u.sublabel} ${u.label}` : u.label}</span>)}
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="take-name">השם שלך</label>
          <input id="take-name" className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </div>

        {showDedication ? (
          <div className="field" style={{ marginTop: 0 }}>
            <div className="pills">
              {(Object.keys(DEDICATION_LABELS) as DedicationKind[]).map((k) => (
                <button type="button" key={k} className="pill" aria-pressed={dedicationKind === k} onClick={() => setDedicationKind(k)}>{DEDICATION_LABELS[k]}</button>
              ))}
            </div>
            <input className="input" maxLength={80} value={dedicationName} onChange={(e) => setDedicationName(e.target.value)}
              placeholder="לדוגמה: יוסף בן אברהם" aria-label="שם נוסף" autoFocus />
          </div>
        ) : (
          <button type="button" className="text-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setShowDedication(true)}>+ להוסיף שם נוסף</button>
        )}

        {notice && <div className="banner" role="alert">{notice}</div>}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn btn-block" disabled={busy || !name.trim() || n === 0}>
          {busy ? 'שומרים…' : notice ? `לקחת את ${n === 1 ? `ה${one}` : `${n} ה${many}`} שנשארו` : 'אישור'}
        </button>
      </form>
    </Sheet>
  );
}

function InfoSheet({ state, slug, isAdmin, one, many, onClose }: { state: CampaignState; slug: string; isAdmin: boolean; one: string; many: string; onClose: () => void }) {
  const { campaign, dedications, activity } = state;
  return (
    <Sheet label="פרטי החלוקה" onClose={onClose}>
      <h2 className="sheet-title">{campaign.title}</h2>
      <div className="stack" style={{ gap: 14 }}>
        <div className="info-block">
          <div className="k">סוג החלוקה</div>
          <div className="v">{campaign.kindLabel} · סבב {hebNum(campaign.round)}</div>
        </div>
        {campaign.openerName && <div className="info-block"><div className="k">נפתחה ע״י</div><div className="v">{campaign.openerName}</div></div>}
        {campaign.deadline && <div className="info-block"><div className="k">תאריך יעד</div><div className="v">{hebrewDate(campaign.deadline)}</div></div>}
        {campaign.completedRounds > 0 && (
          <div className="info-block"><div className="k">הושלם</div><div className="v">{campaign.completedRounds === 1 ? 'פעם אחת' : `${campaign.completedRounds} פעמים`}</div></div>
        )}
        {(Object.keys(DEDICATION_LABELS) as DedicationKind[]).map((k) => {
          const names = dedications.filter((d) => d.kind === k).map((d) => d.name);
          if (!names.length) return null;
          return (
            <div key={k} className="info-block">
              <div className="k">{k === 'ilui' ? 'בנוסף, לעילוי נשמת' : DEDICATION_LABELS[k]}</div>
              <div className="v">{names.join(' · ')}</div>
            </div>
          );
        })}
        {activity.length > 0 && (
          <div className="info-block">
            <div className="k">פעילות אחרונה</div>
            <ul className="activity-list">
              {activity.map((a, i) => (
                <li key={i}>
                  <span className={`dot ${a.kind}`} aria-hidden="true" />
                  <span>{a.kind === 'complete' ? 'הספר הושלם!' : <><b>{a.name ?? 'משתתף'}</b> {a.kind === 'take' ? 'לקח/ה' : 'סיים/ה'} {a.count === 1 ? `${one} אחד` : `${a.count} ${many}`}</>}</span>
                  <time className="when" dateTime={a.at}>{timeAgo(a.at)}</time>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {campaign.dedication?.kind !== 'hatzlacha' && (() => {
        const name = firstName(campaign.dedication?.name ?? site.honoree);
        const refua = campaign.dedication?.kind === 'refua';
        return (
          <Link href={`/tehillim/letters?name=${encodeURIComponent(name)}&for=${slug}${refua ? '&n=0' : '&full=1'}`} className="btn btn-secondary btn-block">
            {refua ? `פרק קי״ט לפי אותיות ${name}` : `סדר אזכרה לפי אותיות ${name}`}
          </Link>
        );
      })()}
      {isAdmin && (
        <Link href={`/c/${slug}/manage`} className="btn btn-secondary btn-block"><SettingsIcon /> ניהול החלוקה</Link>
      )}
      <SiteFooter />
    </Sheet>
  );
}

function Celebration({ slug, dedication, books, onClose }: { slug: string; dedication: string; books: number; onClose: () => void }) {
  // The image is fetched as soon as the screen opens, so the share sheet opens straight from the tap.
  const [image, setImage] = useState<File | null>(null);
  useEffect(() => {
    void loadDoneImage(slug).then(setImage);
  }, [slug]);
  return (
    <div className="backdrop center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="celebrate" role="dialog" aria-modal="true" aria-label="הספר הושלם">
        <div className="glow"><LogoMark size={70} stroke={2.5} /></div>
        <div className="eyebrow">ספר תהילים שלם</div>
        <h2 className="h1">הספר הושלם!</h2>
        <p>תודה לכל מי שקרא. ספר התהילים הושלם <b>{dedication}</b>{books > 1 ? `, כבר ${books} פעמים` : ''}.</p>
        <button className="btn btn-block" onClick={() => void shareDoneImage(slug, `סיימנו ספר תהילים שלם ${dedication}. תודה לכל מי שקרא! מצטרפים לסבב הבא:`, image)}>
          <ShareIcon /> שיתוף תמונת סיום
        </button>
        <button className="btn btn-ghost btn-block" onClick={onClose}>סגירה</button>
      </div>
    </div>
  );
}

/** "ספר ראשון (41 פרקים) · ספר שני (31 פרקים)" for a large selection. */
function summarize(units: PublicUnit[]): string {
  const byGroup = new Map<string, number>();
  for (const u of units) {
    const key = u.copy > 1 || units.some((x) => x.copy !== u.copy) ? `${u.group}, תהילים ${u.copy}` : u.group;
    byGroup.set(key, (byGroup.get(key) ?? 0) + 1);
  }
  return [...byGroup.entries()].map(([g, n]) => `${g} (${n})`).join(' · ');
}

function ShareSheet({ state, onLink, onDone, onClose }: {
  state: CampaignState;
  onLink: () => void;
  onDone: (msg: string) => void;
  onClose: () => void;
}) {
  const message = () => freeListMessage(window.location.origin, state);
  const free = state.counts.free;
  return (
    <Sheet label="שיתוף" onClose={onClose}>
      <h2 className="sheet-title">שיתוף החלוקה</h2>
      <div className="list">
        <button className="list-row" onClick={onLink}>
          <ShareIcon />
          <span className="grow"><span className="title" style={{ display: 'block' }}>קישור לחלוקה</span><span className="sub">כולם בוחרים מהלוח</span></span>
        </button>
        {free > 0 && (
          <button className="list-row" onClick={() => { onClose(); window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, '_blank', 'noopener'); }}>
            <ListIcon />
            <span className="grow"><span className="title" style={{ display: 'block' }}>רשימת הפנויים לוואטסאפ</span><span className="sub">קישור לכל פרק: לוחצים ולוקחים</span></span>
          </button>
        )}
        {free > 0 && (
          <button className="list-row" onClick={() => navigator.clipboard?.writeText(message()).then(() => onDone('הרשימה הועתקה. אפשר להדביק בקבוצה.'))}>
            <CopyIcon />
            <span className="grow"><span className="title" style={{ display: 'block' }}>העתקת הרשימה</span><span className="sub">להדבקה בקבוצה או בכל מקום</span></span>
          </button>
        )}
        <a className="list-row" href={`/c/${state.campaign.slug}/print`} target="_blank" rel="noopener" onClick={onClose}>
          <QrIcon />
          <span className="grow"><span className="title" style={{ display: 'block' }}>דף להדפסה עם קוד QR</span><span className="sub">לתלות בבית הכנסת או בבית האבלים</span></span>
        </a>
      </div>
    </Sheet>
  );
}
