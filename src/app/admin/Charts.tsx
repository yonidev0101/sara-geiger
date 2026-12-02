'use client';

import { useState } from 'react';

// Small, quiet charts for the console. One series each (no legend needed: the title names it),
// thin columns with a 4px rounded top, a hairline baseline, and a tooltip on hover or focus.

const fmt = (n: number) => n.toLocaleString('he-IL');

export function Columns({
  data,
  label,
  color = 'var(--ink)',
  height = 140,
  tickEvery = 1,
}: {
  data: { key: string; label: string; value: number }[];
  label: string;
  color?: string;
  height?: number;
  /** Show every n-th axis label, so long ranges stay readable. */
  tickEvery?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const top = niceMax(max);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  return (
    <figure className="chart" aria-label={label}>
      <div className="chart-plot" style={{ height }}>
        <div className="chart-grid" aria-hidden="true">
          <span style={{ bottom: '100%' }}>{fmt(top)}</span>
          <span style={{ bottom: '50%' }}>{fmt(Math.round(top / 2))}</span>
        </div>
        <div className="chart-cols" onMouseLeave={() => setHover(null)}>
          {data.map((d, i) => (
            <button
              type="button"
              key={d.key}
              className="chart-col"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-label={`${d.label}: ${fmt(d.value)}`}
            >
              <span className="bar" style={{ height: `${(d.value / top) * 100}%`, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }} />
              {i === peak && d.value > 0 && hover === null && data.length <= 31 && (
                <span className="peak" style={{ bottom: `${(d.value / top) * 100}%` }}>{fmt(d.value)}</span>
              )}
            </button>
          ))}
        </div>
        {hover !== null && (
          <div className="chart-tip" style={{ insetInlineStart: `${((hover + 0.5) / data.length) * 100}%` }} role="status">
            <b>{fmt(data[hover].value)}</b>
            <span>{data[hover].label}</span>
          </div>
        )}
      </div>
      <div className="chart-axis" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.key}>{i % tickEvery === 0 ? d.label : ''}</span>
        ))}
      </div>
    </figure>
  );
}

/** Horizontal bars with the name above and the value at the end. Good for "where from" and "which page". */
export function Bars({ rows, color = 'var(--ink)', unit }: { rows: { key: string; label: string; value: number; note?: string }[]; color?: string; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((s, r) => s + r.value, 0);
  if (!rows.length) return <p className="muted" style={{ fontSize: 14, margin: 0 }}>אין עדיין נתונים.</p>;
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.key} title={`${r.label}: ${fmt(r.value)}${unit ? ` ${unit}` : ''}`}>
          <div className="hbar-head">
            <span>{r.label}</span>
            <span className="hbar-val">
              {fmt(r.value)}
              <small>{total ? ` · ${Math.round((r.value / total) * 100)}%` : ''}</small>
            </span>
          </div>
          <div className="hbar-track">
            <span style={{ width: `${(r.value / max) * 100}%`, background: color }} />
          </div>
          {r.note && <div className="hbar-note">{r.note}</div>}
        </li>
      ))}
    </ul>
  );
}

/** Funnel: each step's bar is its share of the first step, with the drop from the step before. */
export function Funnel({ steps }: { steps: { label: string; n: number }[] }) {
  const first = Math.max(1, steps[0]?.n ?? 1);
  return (
    <ol className="funnel">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].n : null;
        const pct = Math.round((s.n / first) * 100);
        const step = prev ? Math.round((s.n / prev) * 100) : null;
        return (
          <li key={s.label}>
            <div className="hbar-head">
              <span>{s.label}</span>
              <span className="hbar-val">{fmt(s.n)}{i > 0 && <small> · {pct}%</small>}</span>
            </div>
            <div className="hbar-track tall"><span style={{ width: `${Math.max(s.n ? 2 : 0, pct)}%`, background: 'var(--gold)' }} /></div>
            {step !== null && prev ? <div className="hbar-note">{step}% מהשלב הקודם</div> : null}
          </li>
        );
      })}
    </ol>
  );
}

function niceMax(n: number): number {
  if (n <= 5) return Math.max(2, Math.ceil(n / 2) * 2);
  const pow = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (n <= m * pow) return m * pow;
  return 10 * pow;
}
