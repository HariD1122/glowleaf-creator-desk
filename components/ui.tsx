'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

/* ---------- types from /api/state ---------- */
export interface CreatorT { creator_id: string; name: string; email: string; niche: string | null; standard_fee: number; max_fee: number }
export interface InvT {
  id: string; invite_code: string; creator_id: string; campaign_title: string; deliverables: string; post_deadline: string; manager_email: string;
  reminder_min: number; close_min: number; state: string; on_table: number | null; final_status: string | null; final_fee: number | null;
  terms_asked: string | null; note: string | null; ai_summary: string | null; offer_sent_at: string | null; reminder_sent_at: string | null;
  closed_at: string | null; has_replied: boolean; counter_used: boolean; bounced?: boolean; creator?: CreatorT;
  escalated_at?: string | null; manager_decision?: string | null; manager_forwarded_at?: string | null;
}
export interface MsgT { id: string; invitation_id: string; direction: 'in' | 'out'; kind: string; body: string; ai_intent: string | null; ai_reason: string | null; at: string }
export interface HeldT { id: string; invitation_id: string; body: string; fee: number | null; reason: string; created_at: string }
export interface StateT {
  campaign: { id: string; name: string; status: string; sent_at: string | null; closed_at: string | null; default_reminder_min: number; default_close_min: number } | null;
  gmail: { email: string } | null; lastTick: string | null; invitations: InvT[]; messages: MsgT[]; held: HeldT[];
  snapshot: { taken_at: string; data: { invitations: Partial<InvT>[] } } | null; events: { event: string; detail: Record<string, unknown>; at: string; invitation_id: string | null }[];
}

export const inr = (v: number | null | undefined) => (v == null ? '–' : '₹' + Math.round(v).toLocaleString('en-IN'));
export const initials = (n = '') => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
export const t = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '');

/** Funnel stage for an invitation. */
export function stageOf(i: InvT): { key: string; label: string; cls: string } {
  if (i.bounced) return { key: 'none', label: 'ID not found', cls: 'bad' };
  if (i.state === 'needs_manager') return { key: 'you', label: 'With manager', cls: 'warn' };
  if (i.state === 'post_manager') return { key: 'neg', label: 'Negotiating', cls: 'prog' };
  if (i.state === 'final') {
    if (i.final_status === 'CONFIRMED') return { key: 'done', label: 'Confirmed', cls: 'ok' };
    if (i.final_status === 'NO_RESPONSE') return { key: 'none', label: 'No response', cls: 'neu' };
    if (i.final_status === 'ESCALATED') return { key: 'you', label: 'With manager', cls: 'warn' };
    return { key: 'dec', label: 'Declined', cls: 'bad' };
  }
  if (i.state === 'countered' || i.state === 'clarify_sent') return { key: 'neg', label: 'Negotiating', cls: 'prog' };
  if (i.state === 'offer_sent' || i.state === 'reminded') return { key: 'wait', label: i.state === 'reminded' ? 'Reminded' : 'Awaiting reply', cls: 'prog' };
  return { key: 'draft', label: 'Not sent', cls: 'neu' };
}

/** One status wording for Results, Founder and Funnel, so every page agrees. */
export function statusLabel(s: { key: string; label: string }) {
  return s.key === 'wait' || s.key === 'neg' ? 'In progress' : s.label;
}

/* ---------- live data ---------- */
export function useLive(intervalMs = 10000) {
  const [data, setData] = useState<StateT | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Could not load data');
      setData(j); setError(null);
    } catch (e) { setError(String(e instanceof Error ? e.message : e)); }
    setLoaded(true);
  }, []);
  useEffect(() => {
    load(); const id = setInterval(load, intervalMs);
    const onRefresh = () => load();
    window.addEventListener('gl-refresh', onRefresh);
    return () => { clearInterval(id); window.removeEventListener('gl-refresh', onRefresh); };
  }, [load, intervalMs]);
  return { data, error, loaded, reload: load };
}

export function useToast() {
  const [msg, setMsg] = useState('');
  const show = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3500); }, []);
  const node = msg ? <div className="toast" role="status">{msg}</div> : null;
  return { show, node };
}

/* ---------- animated numbers ---------- */
export function CountUp({ value, money = false }: { value: number; money?: boolean }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now(), a = from.current, b = value;
    let raf = 0;
    if (typeof document !== 'undefined' && (document.hidden || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)) { setShown(b); from.current = b; return; }
    const step = (n: number) => {
      const k = Math.min(1, (n - start) / 1200), e = 1 - Math.pow(1 - k, 3);
      setShown(a + (b - a) * e);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{money ? inr(shown) : Math.round(shown)}</>;
}

/* ---------- page shell ---------- */
const PAGES = [['/', 'Setup'], ['/inbox', 'Inbox'], ['/funnel', 'Funnel'], ['/results', 'Results'], ['/founder', 'Founder']] as const;

export function Shell({ children, lastTick, needsYou = 0 }: { children: React.ReactNode; lastTick?: string | null; needsYou?: number }) {
  const path = usePathname();
  const [, force] = useState(0);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { const id = setInterval(() => force((x) => x + 1), 15000); return () => clearInterval(id); }, []);
  const mins = lastTick ? Math.round((Date.now() - new Date(lastTick).getTime()) / 60000) : null;
  const flash = (m: string) => { setNote(m); setTimeout(() => setNote(''), 3500); };

  async function clearAll() {
    setBusy(true);
    const r = await fetch('/api/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'CLEAR' }) });
    setBusy(false); setAsk(false);
    window.dispatchEvent(new Event('gl-refresh'));
    flash(r.ok ? 'All campaign data cleared' : 'Could not clear data');
  }

  return (
    <div className="wrap">
      {note && <div className="toast" role="status">{note}</div>}
      <header className="top">
        <Link href="/" className="brand" aria-label="Glowleaf Creator Desk home">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1f4d36" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M5 19c0-8 6-14 14-14 0 8-6 14-14 14z" /><path d="M5 19 13 11" /></svg>
          <b>Glowleaf</b><span>Creator Desk</span>
        </Link>
        <nav className="nav card" aria-label="Pages">
          {PAGES.map(([href, label]) => (
            <Link key={href} href={href} className={path === href ? 'on' : ''}>
              {label}{label === 'Inbox' && needsYou > 0 ? <span className="pill warn" style={{ marginLeft: 6, padding: '1px 7px' }}>{needsYou}</span> : null}
            </Link>
          ))}
        </nav>
        <div className="row" style={{ gap: 10 }}>
          <div className="live"><span className={`dot ${mins == null || mins > 15 ? 'off' : ''}`} />{mins == null ? 'Waiting for first check' : `Checked ${mins < 1 ? 'just now' : `${mins} min ago`}`}</div>
          <button className="btn gho sm noprint" disabled={busy} onClick={() => setAsk(true)} style={{ color: '#8c1d18' }}>Clear data</button>
        </div>
      </header>
      {path === '/' && <BouncePanel />}
      {children}
      {ask && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="clr-title">
          <div className="card" style={{ width: 'min(100%,460px)', padding: 28, background: 'rgba(255,255,255,.97)' }}>
            <h2 id="clr-title" className="serif" style={{ margin: '0 0 8px', fontSize: 28 }}>Clear all campaign data?</h2>
            <p style={{ margin: '0 0 18px', color: '#4d5c54' }}>This deletes every campaign, invitation, email trail and report on all pages, and stops any campaign that is running. The Gmail connection and the list of creators who asked not to be emailed are kept. This cannot be undone.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn gho" onClick={() => setAsk(false)}>Keep data</button>
              <button className="btn danger" disabled={busy} onClick={clearAll}>{busy ? 'Clearing…' : 'Clear data'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Setup page: invitations whose email bounced, flagged as "ID not found". */
function BouncePanel() {
  const { data } = useLive(20000);
  const bad = (data?.invitations || []).filter((i) => i.bounced);
  if (!bad.length) return null;
  return (
    <section className="card bad" style={{ padding: '18px 24px', marginBottom: 20, border: '1px solid #f1b8b3' }}>
      <b style={{ fontWeight: 500 }}>ID not found: {bad.length} email{bad.length > 1 ? 's' : ''} bounced</b>
      <div style={{ fontSize: 14, margin: '4px 0 10px' }}>These creators never received the invitation. Check the address in the roster and send again in a new campaign.</div>
      <div className="row" style={{ gap: 8 }}>
        {bad.map((i) => <span key={i.id} className="pill" style={{ background: '#fff', color: '#8c1d18', border: '1px solid #f1b8b3', padding: '6px 12px' }}>{i.invite_code} · {i.creator?.name} · {i.creator?.email} · ID not found</span>)}
      </div>
    </section>
  );
}

export function Avatar({ name }: { name?: string }) { return <span className="av">{initials(name)}</span>; }

const MANAGER_KINDS = ['escalation', 'manager_reply'];
export function Trail({ msgs, name }: { msgs: MsgT[]; name: string }) {
  if (!msgs.length) return <p className="empty">No emails yet.</p>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {msgs.map((m) => {
        const mgr = MANAGER_KINDS.includes(m.kind);
        const who = m.kind === 'escalation' ? 'To brand manager' : m.kind === 'manager_reply' ? 'Brand manager' : m.direction === 'out' ? 'Team Glowleaf' : name;
        const tag = m.kind === 'creator' || m.kind === 'manager_reply' ? '' : ` · ${m.kind === 'manager' ? 'manual reply' : m.kind === 'manager_forward' ? 'manager decision passed on' : m.kind.replace(/_/g, ' ')}`;
        const out = m.direction === 'out' && !mgr;
        return (
          <div key={m.id} className="bubble" style={{ alignSelf: m.direction === 'out' ? 'flex-end' : 'flex-start', background: mgr ? '#fbecd7' : out ? '#1f4d36' : '#fff', color: out ? '#fff' : '#1f2a24', border: mgr ? '1px solid #ecc88f' : undefined }}>
            <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>{who} · {t(m.at)}{tag}</div>
            <div style={{ fontSize: 15, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{m.body}</div>
          </div>
        );
      })}
    </div>
  );
}
