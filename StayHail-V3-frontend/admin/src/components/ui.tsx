'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { API_MODE } from '@/lib/api/client';
import { initials } from '@/lib/format';
import { Icon, type IconName } from './Icon';

/* ---------- buttons ---------- */

type BtnKind = 'primary' | 'secondary' | 'quiet' | 'dark' | 'ghost' | 'danger';

export function Button({ kind = 'primary', small, block, grow, icon, busy, disabled, children, onClick, type = 'button', title }: {
  kind?: BtnKind; small?: boolean; block?: boolean; grow?: boolean; icon?: IconName; busy?: boolean; disabled?: boolean; children: ReactNode;
  onClick?: () => void; type?: 'button' | 'submit'; title?: string;
}) {
  const cls = ['btn', `btn-${kind}`, small && 'btn-sm', block && 'btn-block', grow && 'grow', busy && 'is-busy'].filter(Boolean).join(' ');
  const darkSpin = kind !== 'primary' && kind !== 'dark';
  return (
    <button type={type} className={cls} onClick={onClick} disabled={disabled} aria-busy={busy || undefined} title={title}>
      {busy ? <span className={`spin${darkSpin ? ' dark' : ''}`} aria-hidden="true" /> : icon ? <Icon name={icon} /> : null}
      {children}
    </button>
  );
}

export function Chip({ on, children, onClick, count }: { on?: boolean; children: ReactNode; onClick?: () => void; count?: number }) {
  return (
    <button type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={!!on} onClick={onClick}>
      {children}{count !== undefined ? <span className="n">· {count}</span> : null}
    </button>
  );
}

export function ChipGroup<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="adm-tools" role="group" aria-label={label}>
      {options.map((o) => <Chip key={o.value} on={value === o.value} count={o.count} onClick={() => onChange(o.value)}>{o.label}</Chip>)}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg tight" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/* ---------- small display ---------- */

export const Tag = ({ children, tone, icon }: { children: ReactNode; tone?: 'sand' | 'line' | 'err'; icon?: IconName }) => (
  <span className={`tag${tone ? ` tag-${tone}` : ''}`}>{icon ? <Icon name={icon} /> : null}{children}</span>
);

export const Status = ({ children, tone }: { children: ReactNode; tone?: 'muted' | 'warn' | 'live' }) => (
  <span className={`status${tone ? ` ${tone}` : ''}`}>{children}</span>
);

export const Avatar = ({ name, size }: { name: string | null | undefined; size?: 'sm' | 'lg' }) => (
  <span className={`avatar${size ? ` avatar-${size}` : ''}`} aria-hidden="true">{initials(name)}</span>
);

export function Notice({ children, tone = 'info', icon = 'info' }: { children: ReactNode; tone?: 'info' | 'warm' | 'error'; icon?: IconName }) {
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}><Icon name={icon} /><div>{children}</div></div>;
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <input type="checkbox" role="switch" className="switch" checked={checked} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="adm-search">
      <Icon name="search" />
      <span className="sr">{placeholder}</span>
      <input type="search" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** Debounced copy of a value, for search boxes that query the API. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** In the stacked (narrow) review layout, bring the detail card into view after picking a row. */
export function revealDetail(id = 'detail') {
  if (typeof window === 'undefined' || !window.matchMedia('(max-width: 1100px)').matches) return;
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

/* ---------- photos ---------- */

const DEMO = ['lodge-wide', 'bedroom-warm', 'lounge', 'valley', 'lake-tall', 'dining-tall', 'cabin-tall', 'aframe-view', 'peaks', 'trail-tall', 'bedroom-view', 'forest'];
export function demoPhoto(seed: string, tall = false) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = tall ? DEMO.filter((d) => d.endsWith('tall')) : DEMO;
  return `/demo/${pool[h % pool.length]}.webp`;
}

/** A photo slot. Without a real URL it shows a labelled demo image, never a fake listing photo. */
export function Photo({ url, seed, tall, className, quiet, label, children }: { url: string | null | undefined; seed: string; tall?: boolean; className?: string; quiet?: boolean; label: string; children?: ReactNode }) {
  const real = !!url;
  return (
    <div className={`ph${real ? ' ph-real' : ''}${quiet ? ' ph-quiet' : ''} ${className ?? ''}`} role="img" aria-label={real ? label : `Demo photo: ${label}`}
      style={{ backgroundImage: `url("${url || demoPhoto(seed, tall)}")` }}>{children}</div>
  );
}

/* ---------- states ---------- */

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div aria-busy="true" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="skel skel-row" />)}</div>;
}

export function Empty({ icon = 'check', title, body }: { icon?: IconName; title: string; body?: string }) {
  return (
    <div className="state">
      <span className="ico"><Icon name={icon} /></span>
      <p className="t-section">{title}</p>
      {body ? <p className="t-small t-muted" style={{ maxWidth: 420 }}>{body}</p> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const status = (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  const missing = status === 404 || status === 405 || status === 501;
  return (
    <div className="state">
      <span className="ico"><Icon name={missing ? 'info' : 'alert'} /></span>
      <p className="t-section">{missing ? "Your API doesn't have this route yet" : "Couldn't load this"}</p>
      <p className="t-small t-muted" style={{ maxWidth: 460 }}>
        {missing ? 'This page is ready, but the matching admin route returned "not found". Add it to the API or change its path in src/lib/api/endpoints.ts.' : message}
      </p>
      {onRetry && !missing ? <Button kind="secondary" small onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}

export function DemoBanner() {
  if (API_MODE !== 'demo') return null;
  return <div className="demo-banner" role="note">Demo data: not connected to the StayHail API</div>;
}

/* ---------- modal ---------- */

export function Modal({ open, title, onClose, children, footer }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => ref.current?.querySelector<HTMLElement>('textarea, input, button')?.focus(), 30);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-wrap">
      <button type="button" className="scrim" aria-label="Close" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <h2 className="t-head">{title}</h2>
        {children}
        {footer ? <div className="row" style={{ gap: 10, marginTop: 20, justifyContent: 'flex-end', flexWrap: 'wrap' }}>{footer}</div> : null}
      </div>
    </div>
  );
}

/** Asks for a reason the host or user will see. Used for rejections and suspensions. */
type ReasonProps = {
  open: boolean; title: string; intro: string; presets: string[]; confirm: string; busy?: boolean; error?: string | null;
  onCancel: () => void; onConfirm: (reason: string) => void;
};
export function ReasonModal(props: ReasonProps) {
  // Mounting only while open gives every opening a fresh, empty reason.
  return props.open ? <ReasonModalBody {...props} /> : null;
}

function ReasonModalBody({ title, intro, presets, confirm, busy, error, onCancel, onConfirm }: ReasonProps) {
  const [reason, setReason] = useState('');
  return (
    <Modal open title={title} onClose={onCancel}
      footer={<>
        <Button kind="secondary" small onClick={onCancel}>Cancel</Button>
        <Button kind="dark" small busy={busy} disabled={reason.trim().length < 4} onClick={() => onConfirm(reason.trim())}>{confirm}</Button>
      </>}>
      <p className="t-small t-muted">{intro}</p>
      <div className="adm-tools" style={{ marginTop: 14 }}>
        {presets.map((p) => <Chip key={p} on={reason === p} onClick={() => setReason(p)}>{p}</Chip>)}
      </div>
      <label className="field" style={{ marginTop: 14 }}>
        <span className="label">Reason</span>
        <textarea className="input" value={reason} maxLength={240} onChange={(e) => setReason(e.target.value)} placeholder="Say what to change, in plain words." />
        <span className="hint">{reason.length}/240</span>
      </label>
      {error ? <div style={{ marginTop: 10 }}><Notice tone="error" icon="alert">{error}</Notice></div> : null}
    </Modal>
  );
}

/* ---------- toast ---------- */

const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(null), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div aria-live="polite">{msg ? <div className="toast fixed" role="status"><Icon name="check" />{msg}</div> : null}</div>
    </ToastCtx.Provider>
  );
}
