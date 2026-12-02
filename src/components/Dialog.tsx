'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// The site's own confirm and prompt windows, in place of the browser's plain ones.
// Usage: const dialog = useDialog(); if (await dialog.confirm({ title: '…' })) { … }

type Tone = 'default' | 'danger';
type IconName = 'book-plus' | 'book-minus' | 'trash' | 'refresh' | 'lock' | 'release' | 'edit' | 'logout' | 'restore';

export interface ConfirmOptions {
  title: string;
  body?: React.ReactNode;
  /** Short facts shown as a quiet list under the text. */
  points?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
  icon?: IconName;
  /** A number or short word shown on the icon, such as the new book's number. */
  badge?: string;
}

export interface PromptOptions extends ConfirmOptions {
  label?: string;
  initial?: string;
  placeholder?: string;
  maxLength?: number;
}

type Request =
  | { kind: 'confirm'; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; opts: PromptOptions; resolve: (v: string | null) => void };

interface DialogApi {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  prompt: (opts: PromptOptions) => Promise<string | null>;
}

const Ctx = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const api = useContext(Ctx);
  if (!api) throw new Error('useDialog must be used inside <DialogProvider>');
  return api;
}

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [req, setReq] = useState<Request | null>(null);
  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ kind: 'confirm', opts, resolve })), []);
  const prompt = useCallback((opts: PromptOptions) => new Promise<string | null>((resolve) => setReq({ kind: 'prompt', opts, resolve })), []);
  const api = useRef<DialogApi>({ confirm, prompt }).current;

  return (
    <Ctx.Provider value={api}>
      {children}
      {req && (
        <DialogWindow
          key={req.opts.title}
          req={req}
          onDone={(value) => {
            if (req.kind === 'confirm') req.resolve(value !== null);
            else req.resolve(value);
            setReq(null);
          }}
        />
      )}
    </Ctx.Provider>
  );
}

function DialogWindow({ req, onDone }: { req: Request; onDone: (value: string | null) => void }) {
  const { opts } = req;
  const tone = opts.tone ?? 'default';
  const [text, setText] = useState(req.kind === 'prompt' ? req.opts.initial ?? '' : '');
  const [closing, setClosing] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<Element | null>(null);

  const finish = useCallback(
    (value: string | null) => {
      setClosing(true);
      setTimeout(() => onDone(value), 140);
    },
    [onDone],
  );

  useEffect(() => {
    returnFocus.current = document.activeElement;
    // A risky action starts on "cancel", so a stray Enter never deletes anything.
    (inputRef.current ?? (tone === 'danger' ? cancelRef.current : okRef.current))?.focus();
    if (inputRef.current) inputRef.current.select();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      (returnFocus.current as HTMLElement | null)?.focus?.();
    };
  }, [tone]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish(null);
      if (e.key === 'Tab' && cardRef.current) {
        const items = cardRef.current.querySelectorAll<HTMLElement>('button, input');
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [finish]);

  const canSubmit = req.kind === 'confirm' || text.trim().length > 0;
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (canSubmit) finish(req.kind === 'prompt' ? text.trim() : '');
  };

  return (
    <div className={`dlg-backdrop ${closing ? 'out' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && finish(null)}>
      <div
        ref={cardRef}
        className={`dlg ${tone}`}
        role={tone === 'danger' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="dlg-title"
        aria-describedby={opts.body ? 'dlg-body' : undefined}
      >
        <form onSubmit={submit}>
          {opts.icon && (
            <div className="dlg-icon" aria-hidden="true">
              <Icon name={opts.icon} />
              {opts.badge && <span className="dlg-badge">{opts.badge}</span>}
            </div>
          )}
          <h2 id="dlg-title" className="dlg-title">{opts.title}</h2>
          {opts.body && <div id="dlg-body" className="dlg-body">{opts.body}</div>}
          {opts.points && opts.points.length > 0 && (
            <ul className="dlg-points">
              {opts.points.map((p) => <li key={p}>{p}</li>)}
            </ul>
          )}
          {req.kind === 'prompt' && (
            <div className="field" style={{ marginTop: 16, textAlign: 'start' }}>
              {req.opts.label && <label htmlFor="dlg-input">{req.opts.label}</label>}
              <input id="dlg-input" ref={inputRef} className="input" value={text} maxLength={req.opts.maxLength ?? 80}
                placeholder={req.opts.placeholder} onChange={(e) => setText(e.target.value)} autoComplete="off" />
            </div>
          )}
          <div className="dlg-actions">
            <button ref={okRef} type="submit" className={`btn btn-block ${tone === 'danger' ? 'btn-solid-danger' : ''}`} disabled={!canSubmit}>
              {opts.confirmLabel ?? 'אישור'}
            </button>
            <button ref={cancelRef} type="button" className="btn btn-ghost btn-block" onClick={() => finish(null)}>
              {opts.cancelLabel ?? 'ביטול'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Icon({ name }: { name: IconName }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const book = <path d="M5 19V6a2 2 0 0 1 2-2h11v13H7a2 2 0 0 0-2 2Zm0 0a2 2 0 0 0 2 2h11" {...p} />;
  const paths: Record<IconName, React.ReactNode> = {
    'book-plus': <>{book}<path d="M11.5 8v6M8.5 11h6" {...p} /></>,
    'book-minus': <>{book}<path d="M8.5 11h6" {...p} /></>,
    trash: <path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 12.5a1.5 1.5 0 0 0 1.5 1.5h6a1.5 1.5 0 0 0 1.5-1.5l1-12.5M9.5 7V4.5h5V7" {...p} />,
    refresh: <path d="M19.5 8.5A8 8 0 0 0 5 7M4.5 15.5A8 8 0 0 0 19 17M19.5 4v4.5H15M4.5 20v-4.5H9" {...p} />,
    lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5" {...p} /><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" {...p} /></>,
    release: <path d="M8 12h11M15 8l4 4-4 4M5 5v14" {...p} />,
    edit: <path d="M4.5 19.5h4l10-10a2.8 2.8 0 0 0-4-4l-10 10v4ZM13.5 6.5l4 4" {...p} />,
    logout: <path d="M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l-4-4 4-4M6 12h10" {...p} />,
    restore: <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9" {...p} />,
  };
  return <svg viewBox="0 0 24 24" width="30" height="30">{paths[name]}</svg>;
}
