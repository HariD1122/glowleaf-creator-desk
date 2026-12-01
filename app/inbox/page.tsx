'use client';
import { useMemo, useState } from 'react';
import { Shell, useLive, useToast, CountUp, Avatar, Trail, inr, t, stageOf, type InvT } from '@/components/ui';

export default function InboxPage() {
  const { data, loaded, reload } = useLive(10000);
  const toast = useToast();
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [fee, setFee] = useState('');
  const [busy, setBusy] = useState(false);

  const invs = data?.invitations || [];
  const msgs = data?.messages || [];
  const lastIn = (id: string) => msgs.filter((m) => m.invitation_id === id && m.direction === 'in').slice(-1)[0];
  const threads = useMemo(() => invs.filter((i) => msgs.some((m) => m.invitation_id === i.id && m.direction === 'in'))
    .sort((a, b) => Number(b.state === 'needs_manager') - Number(a.state === 'needs_manager') || (lastIn(b.id)?.at || '').localeCompare(lastIn(a.id)?.at || '')),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [invs, msgs]);
  const cur: InvT | undefined = invs.find((i) => i.id === sel) || threads[0];
  const curMsgs = cur ? msgs.filter((m) => m.invitation_id === cur.id) : [];
  const held = (data?.held || []).filter((h) => h.invitation_id === cur?.id);
  const needs = invs.filter((i) => i.state === 'needs_manager').length;
  const autoCount = (data?.events || []).filter((e) => e.event === 'decision' && (e.detail as { enforced?: { action?: string } }).enforced?.action !== 'ESCALATE').length;
  const managerMsgs = msgs.filter((m) => m.kind === 'manager_reply');
  const first = cur?.creator?.name.split(' ')[0] || '';

  async function send(force = false) {
    if (!cur) return;
    setBusy(true);
    const r = await fetch('/api/inbox/reply', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invitationId: cur.id, body: msg, fee, force }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return toast.show(j.error || 'Could not send.');
    if (j.held) toast.show('Held: the fee is above the approved max. Check below.');
    else { toast.show(`Sent in thread [${cur.invite_code}]`); setMsg(''); setFee(''); }
    reload();
  }
  async function heldAction(id: string, action: 'send' | 'drop' | 'edit') {
    const r = await fetch('/api/held', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) });
    const j = await r.json();
    if (!r.ok) return toast.show(j.error || 'Something went wrong.');
    if (action === 'edit') { setMsg(j.body); setFee(String(cur?.creator?.max_fee ?? j.fee ?? '')); toast.show('Draft moved back to the reply box. Adjust and send.'); }
    else toast.show(action === 'send' ? 'Sent.' : 'Not sent.');
    reload();
  }
  async function checkNow() {
    toast.show('Checking Gmail for new replies…');
    const r = await fetch('/api/check', { method: 'POST' }); const j = await r.json();
    toast.show(j.skipped ? 'Checked less than a minute ago.' : `Done. ${j.results?.length ? j.results.join(' · ') : 'No changes.'}`); reload();
  }

  return (
    <Shell lastTick={data?.lastTick} needsYou={needs}>
      {toast.node}
      <section className="hero">
        <div>
          <p className="eyebrow">{data?.campaign ? `${data.campaign.name} · started ${t(data.campaign.sent_at)}` : loaded ? 'No campaign yet' : 'Loading…'}</p>
          <h1 className="title">Replies from your creators</h1>
          <button className="btn gho sm noprint" style={{ marginTop: 14 }} onClick={checkNow}>Check now</button>
        </div>
        <div className="tiles">
          <div className="card tile float"><small>Conversations</small><b><CountUp value={threads.length} /></b></div>
          <div className="card tile float2" style={{ background: 'rgba(251,236,215,.85)' }}><small style={{ color: '#8a5a12' }}>With manager</small><b style={{ color: '#8a5a12' }}><CountUp value={needs} /></b></div>
          <div className="card tile float"><small>Handled for you</small><b><CountUp value={autoCount} /></b></div>
        </div>
      </section>

      {!threads.length ? <div className="card empty">{!loaded ? 'Loading…' : 'No creator replies yet. They appear here within 10 minutes of arriving in Gmail.'}</div> : (
        <section className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
          <div className="card" style={{ flex: '1 1 320px', padding: 10 }}>
            {threads.map((i) => {
              const ask = i.state === 'needs_manager'; const on = cur?.id === i.id; const st = stageOf(i);
              return (
                <button key={i.id} onClick={() => { setSel(i.id); setMsg(''); setFee(''); }} className={ask ? 'hot' : ''}
                  style={{ display: 'flex', gap: 12, width: '100%', textAlign: 'left', padding: 14, borderRadius: 16, marginBottom: 4, cursor: 'pointer', font: 'inherit', color: 'inherit', border: `1px solid ${on ? '#cfe0d2' : 'transparent'}`, background: on ? '#fff' : ask ? 'rgba(251,236,215,.45)' : 'transparent' }}>
                  <Avatar name={i.creator?.name} />
                  <span style={{ flex: 1 }}>
                    <span className="row" style={{ justifyContent: 'space-between', gap: 8 }}><b style={{ fontWeight: 500 }}>{i.creator?.name}</b><small style={{ color: '#6b746e' }}>{t(lastIn(i.id)?.at)}</small></span>
                    <span style={{ display: 'block', fontSize: 13, color: '#5d6b63', margin: '2px 0 6px' }}>{i.invite_code} · {(lastIn(i.id)?.body || '').slice(0, 60)}</span>
                    <span className={`pill ${st.cls}`}>{st.label}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {cur && (
            <div style={{ flex: '999 1 560px', display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="card" style={{ padding: 24 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div><div className="serif" style={{ fontSize: 26 }}>{cur.creator?.name}</div><div style={{ fontSize: 14, color: '#5d6b63' }}>{cur.invite_code} · Glowleaf: {cur.creator?.name} – {cur.deliverables}</div></div>
                  <div className="row" style={{ gap: 8 }}><span className="pill ok">Standard {inr(cur.creator?.standard_fee)}</span><span className="pill bad">Max {inr(cur.creator?.max_fee)}</span></div>
                </div>
                <div style={{ margin: '20px 0' }}><Trail msgs={curMsgs} name={cur.creator?.name || 'Creator'} /></div>
                {cur.state === 'needs_manager' && (
                  <div className="warn hot" style={{ borderRadius: 16, padding: '14px 16px' }}>
                    <b style={{ fontWeight: 500 }}>Sent to the brand manager at {t(cur.escalated_at)}</b>
                    <div style={{ fontSize: 14 }}>{cur.manager_email} was emailed this request and will reply by email; her decision is passed to {first} automatically.{cur.ai_summary ? ` ${cur.ai_summary}` : ''}{cur.terms_asked ? ` · Asked for: ${cur.terms_asked}` : ''}</div>
                  </div>
                )}
                {cur.state !== 'needs_manager' && cur.manager_decision && (
                  <div className="ok" style={{ borderRadius: 16, padding: '14px 16px', marginBottom: 10 }}>
                    <b style={{ fontWeight: 500 }}>Manager decision: {cur.manager_decision.toLowerCase()}</b>
                    <div style={{ fontSize: 14 }}>Passed on to {first}{cur.manager_forwarded_at ? ` at ${t(cur.manager_forwarded_at)}` : ''}.</div>
                  </div>
                )}
                {cur.state !== 'needs_manager' && cur.ai_summary && (
                  <div className="ok" style={{ borderRadius: 16, padding: '14px 16px' }}>
                    <b style={{ fontWeight: 500 }}>What happened</b>
                    <div style={{ fontSize: 14 }}>{cur.ai_summary}{cur.terms_asked ? ` · Asked for: ${cur.terms_asked}` : ''}</div>
                  </div>
                )}
              </div>

              {held.map((h) => (
                <div key={h.id} className="card bad" style={{ padding: 20, border: '1px solid #f1b8b3' }}>
                  <b style={{ fontWeight: 500 }}>This email is on hold</b>
                  <div style={{ fontSize: 14, margin: '4px 0 12px' }}>{h.reason}. Check before it goes out.</div>
                  <div className="row" style={{ gap: 8 }}>
                    <button className="btn danger" onClick={() => heldAction(h.id, 'send')}>Confirm and send</button>
                    <button className="btn gho" onClick={() => heldAction(h.id, 'edit')}>Edit</button>
                    <button className="btn gho" onClick={() => heldAction(h.id, 'drop')}>Don’t send</button>
                  </div>
                </div>
              ))}

              <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="row"><b style={{ fontWeight: 500, marginRight: 'auto' }}>Reply to the creator yourself (optional)</b>
                  <button className="btn gho" onClick={() => setMsg(`Hi ${first},\n\nThank you for your message. We are happy to go ahead with your request.`)}>Accept</button>
                  <button className="btn gho" onClick={() => setMsg(`Hi ${first},\n\nThank you for your message. Unfortunately we are not able to offer that for this campaign, but we would love to go ahead with the deliverables as shared.`)}>Decline</button>
                </div>
                <label className="field">Message (sent in the same email thread, signed Team Glowleaf)
                  <textarea rows={5} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
                  <label className="field">Fee in this reply (₹, optional)<input value={fee} inputMode="numeric" onChange={(e) => setFee(e.target.value)} style={{ width: 200 }} /></label>
                  <button className="btn pri" disabled={busy || msg.trim().length < 2} onClick={() => send(false)}>{busy ? 'Sending…' : 'Send reply'}</button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="card" style={{ marginTop: 20, padding: '20px 24px' }}>
        <b style={{ fontWeight: 500 }}>Manager replies</b>
        {!managerMsgs.length ? <p style={{ margin: '8px 0 0', fontSize: 14, color: '#5d6b63' }}>No manager replies yet. Escalations go to the manager email in the roster; her replies are stored here.</p> : managerMsgs.map((m) => {
          const inv = invs.find((i) => i.id === m.invitation_id);
          return <div key={m.id} style={{ marginTop: 10, padding: '12px 16px', borderRadius: 14, background: '#fbecd7', border: '1px solid #ecc88f', fontSize: 14 }}>
            <b style={{ fontWeight: 500 }}>{inv ? `${inv.invite_code} ${inv.creator?.name}` : 'Invite'}</b> <span style={{ color: '#6b746e' }}>{t(m.at)}</span>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{m.body}</div>
          </div>;
        })}
      </section>

      <section className="card" style={{ marginTop: 20, padding: '20px 24px' }}>
        <b style={{ fontWeight: 500 }}>Activity</b>
        {(data?.events || []).filter((e) => e.event !== 'decision' || true).slice(0, 15).map((e, k) => {
          const inv = invs.find((i) => i.id === e.invitation_id);
          const d = e.detail as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
          const text = e.event === 'decision' ? `read reply as ${d.gemini?.intent}, action ${d.enforced?.action}${d.enforced?.override ? ` (guardrail: ${d.enforced.override})` : ''}`
            : e.event === 'final' ? `closed as ${d.status}${d.fee ? ` at ${inr(d.fee)}` : ''}` : e.event.replace(/_/g, ' ') + (d.error ? `: ${String(d.error).slice(0, 120)}` : '');
          return <div key={k} className="row" style={{ padding: '10px 0', borderTop: '1px solid #ebeee9', fontSize: 14, flexWrap: 'nowrap' }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', background: e.event.includes('error') ? '#b3261e' : e.event === 'final' ? '#3e7d5a' : '#d68c28' }} />
            <span><b style={{ fontWeight: 500 }}>{inv ? `${inv.invite_code} ${inv.creator?.name}` : 'Campaign'}</b> · {text} <span style={{ color: '#6b746e' }}>{t(e.at)}</span></span>
          </div>;
        })}
      </section>
    </Shell>
  );
}
