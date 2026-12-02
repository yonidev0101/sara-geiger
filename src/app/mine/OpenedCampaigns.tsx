'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SettingsIcon } from '@/components/Icons';
import { api } from '@/components/client';
import type { CampaignSummary } from '@/lib/types';

type Opened = CampaignSummary & { status: 'active' | 'closed'; deleted: boolean };

/** The management keys this phone keeps, one for every campaign opened on it. */
function storedKeys(): { slug: string; key: string }[] {
  const out: { slug: string; key: string }[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      const m = name?.match(/^mizmor\.admin\.(.+)$/);
      const key = name ? localStorage.getItem(name) : null;
      if (m && key) out.push({ slug: m[1], key });
    }
  } catch {
    // storage blocked
  }
  return out;
}

/** "Campaigns I opened": every campaign opened on this phone, with a way into its management. */
export function OpenedCampaigns() {
  const [list, setList] = useState<Opened[] | null>(null);

  useEffect(() => {
    const keys = storedKeys();
    if (!keys.length) return setList([]);
    api<{ campaigns: Opened[] }>('/api/mine/opened', { campaigns: keys })
      .then((r) => setList(r.campaigns.filter((c) => !c.deleted)))
      .catch(() => setList([]));
  }, []);

  if (!list?.length) return null;
  return (
    <>
      <div className="section-label"><span>החלוקות שפתחתי</span><span>{list.length}</span></div>
      <div className="list">
        {list.map((c) => {
          const pct = c.counts.total ? Math.round((c.counts.read / c.counts.total) * 100) : 0;
          return (
            <Link key={c.slug} href={`/c/${c.slug}/manage`} className="list-row">
              <span className="badge-num" style={{ fontSize: 15 }}>{pct}%</span>
              <span className="grow">
                <span className="title" style={{ display: 'block' }}>{c.title}</span>
                <span className="sub">
                  {c.kindLabel}{c.copies > 1 ? ` · ${c.copies} ספרים` : ''} · {c.participants} משתתפים{c.status === 'closed' ? ' · סגורה' : ''}
                </span>
              </span>
              <span className="chev" aria-label="ניהול"><SettingsIcon /></span>
            </Link>
          );
        })}
      </div>
    </>
  );
}
