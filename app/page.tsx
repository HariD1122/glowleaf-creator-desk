'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Shell, useLive, useToast, CountUp, Avatar, inr } from '@/components/ui';

interface Row {
  invite_code: string; creator_id: string; name: string; email: string; niche: string; standard_fee: number; max_fee: number;
  campaign_title: string; deliverables: string; post_deadline: string; manager_email: string; reminder_min?: number; close_min?: number;
}

const blank = { name: '', email: '', niche: '', std: '', max: '', campaign: '', deliverables: '', deadline: '', manager: '' };
const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

function checkRows(rows: Row[], defRem: number, defCls: number): string[] {
  const e: string[] = [];
  const seen = new Set<string>();
  const emails = new Map<string, string>();
  rows.forEach((r) => {
    if (seen.has(r.invite_code)) e.push(`${r.invite_code}: invite ID is used twice.`);
    seen.add(r.invite_code);
    const em = r.email.trim().toLowerCase();
    if (em && isEmail(em)) {
      const other = emails.get(em);
      if (other && other !== r.creator_id) e.push(`${r.invite_code}: ${r.email} is already used by creator ${other}. One address would get two invitations.`);
      emails.set(em, r.creator_id);
    }
    if (r.reminder_min != null || r.close_min != null) {
      const rr = r.reminder_min ?? defRem, cc = r.close_min ?? defCls;
      if (!(rr > 0) || !(cc > 0)) e.push(`${r.invite_code}: timers must be whole minutes above zero.`);
      else if (rr >= cc) e.push(`${r.invite_code}: the reminder (${rr} min) must come before the close time (${cc} min).`);
    }
    if (!isEmail(r.email)) e.push(`${r.invite_code}: creator email is missing or invalid.`);
    if (!isEmail(r.manager_email)) e.push(`${r.invite_code}: manager email is missing or invalid.`);
    if (!(r.standard_fee > 0) || !(r.max_fee > 0)) e.push(`${r.invite_code}: fees must be numbers.`);
    else if (r.max_fee < r.standard_fee) e.push(`${r.invite_code}: max fee is lower than the standard fee.`);
    if (!r.deliverables || !r.post_deadline || !r.campaign_title) e.push(`${r.invite_code}: campaign, deliverables and deadline are required.`);
  });
  return e;
}

export default function SetupPage() {
  const { data, reload } = useLive(10000);
  const toast = useToast();
  const [rem, setRem] = useState(45);
  const [cls, setCls] = useState(90);
  const [tab, setTab] = useState<'upload' | 'manual'>('upload');
  const [rows, setRows] = useState<Row[]>([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('gmail');
    if (q === 'connected') toast.show('Gmail connected');
    if (q === 'error') toast.show('Gmail could not be connected. Check that this address is a test user, then try again.');
    if (q) window.history.replaceState(null, '', '/');
  }, [toast.show]);

  const errors = useMemo(() => [...fileErrors, ...checkRows(rows, rem, cls)], [fileErrors, rows, rem, cls]);
  const timerOf = (r: Row) => ({ r: r.reminder_min ?? rem, c: r.close_min ?? cls });
  const maxClose = rows.length ? Math.max(...rows.map((r) => timerOf(r).c)) : cls;
  const stdSum = rows.reduce((a, r) => a + (r.standard_fee || 0), 0);
  const maxSum = rows.reduce((a, r) => a + (r.max_fee || 0), 0);
  const canSend = rows.length > 0 && errors.length === 0 && !!data?.gmail && !busy;
  const running = data?.campaign?.status === 'active';

  async function upload(file: File) {
    const fd = new FormData(); fd.append('file', file);
    setBusy(true);
    try {
      const r = await fetch('/api/roster/parse', { method: 'POST', body: fd });
      const j = await r.json();
      setRows(j.rows || []); setFileErrors(j.errors || []); setFileName(file.name);
    } catch { setFileErrors(['Upload failed. Please try again.']); }
    setBusy(false);
  }

  function addManual() {
    const n = rows.length + 1;
    const code = `INV-${String(n).padStart(3, '0')}`;
    const prev = rows[rows.length - 1];
    setRows([...rows, {
      invite_code: code, creator_id: `C${String(n).padStart(3, '0')}`, name: form.name.trim(), email: form.email.trim(), niche: form.niche.trim(),
      standard_fee: Number(form.std.replace(/[^\d]/g, '')), max_fee: Number(form.max.replace(/[^\d]/g, '')),
      campaign_title: form.campaign.trim() || prev?.campaign_title || '', deliverables: form.deliverables.trim() || prev?.deliverables || '',
      post_deadline: form.deadline.trim() || prev?.post_deadline || '', manager_email: form.manager.trim() || prev?.manager_email || ''
    }]);
    setForm({ ...blank, campaign: form.campaign, deliverables: form.deliverables, deadline: form.deadline, manager: form.manager });
  }

  function setRowTimer(code: string, k: 'reminder_min' | 'close_min', v: string) {
    setRows(rows.map((r) => (r.invite_code === code ? { ...r, [k]: Math.max(0, parseInt(v, 10) || 0) } : r)));
  }

  async function send() {
    setBusy(true); setConfirm(false);
    try {
      const r = await fetch('/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows, reminder: rem, close: cls }) });
      const j = await r.json();
      if (!r.ok) { setFileErrors(j.errors || ['Sending failed.']); toast.show('Nothing was sent. Fix the problems shown.'); }
      else {
        const failed = (j.results || []).filter((x: { ok: boolean }) => !x.ok);
        toast.show(failed.length ? `${j.results.length - failed.length} sent, ${failed.length} failed. See the Inbox activity.` : `${j.results.length} invitations sent. Watch replies in the Inbox.`);
        setRows([]); setFileName(''); reload();
      }
    } catch { toast.show('Sending failed. Please try again.'); }
    setBusy(false);
  }

  const f = (k: keyof typeof blank, label: string, ph = '', mode?: 'numeric') => (
    <label className="field">{label}<input value={form[k]} placeholder={ph} inputMode={mode} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></label>
  );

  return (
    <Shell lastTick={data?.lastTick} needsYou={data?.invitations.filter((i) => i.state === 'needs_manager').length}>
      {toast.node}
      <section className="hero">
        <div style={{ maxWidth: 620 }}>
          <p className="eyebrow">New campaign</p>
          <h1 className="title">Invite your creators in one go</h1>
          <p className="lede">Upload the roster or add creators by hand, check every row, then send. Nothing goes out until you confirm.</p>
        </div>
        <div className="tiles">
          <div className="card tile float"><small>Creators</small><b><CountUp value={rows.length} /></b></div>
          <div className="card tile float2"><small>Opening offers</small><b><CountUp value={stdSum} money /></b></div>
          <div className="card tile float"><small>Max exposure</small><b style={{ color: '#9a4f3c' }}><CountUp value={maxSum} money /></b></div>
        </div>
      </section>

      {!data?.gmail ? (
        <section className="card row" style={{ padding: '18px 24px', marginBottom: 20, background: 'rgba(251,236,215,.85)' }}>
          <div style={{ flex: 1 }}><b style={{ color: '#6e4510' }}>Connect Gmail to send invitations</b><div style={{ fontSize: 14, color: '#6e4510' }}>Emails go out from your Gmail address and replies are read from the same threads.</div></div>
          <a className="btn pri" href="/api/gmail/connect">Connect Gmail</a>
        </section>
      ) : (
        <section className="row" style={{ marginBottom: 14, fontSize: 14, color: '#4d5c54' }}>
          <span className="pill ok">Gmail connected</span> Sending as {data.gmail.email}
          <a href="/api/gmail/connect" style={{ fontSize: 13 }}>Reconnect</a>
          {running && <span className="pill warn">Campaign “{data.campaign?.name}” is running · <Link href="/inbox">open Inbox</Link></span>}
        </section>
      )}

      <section className="card row" style={{ padding: '20px 24px', gap: '18px 32px' }}>
        <b style={{ fontWeight: 500 }}>Default timers for every invitation</b>
        <div className="row" style={{ gap: 10 }}>
          <span style={{ fontSize: 14, color: '#4d5c54' }}>Reminder after</span>
          <button className="btn gho sq" aria-label="Reminder 5 minutes earlier" onClick={() => setRem(Math.max(5, rem - 5))}>−</button>
          <span className="serif" style={{ minWidth: 76, textAlign: 'center', fontSize: 22, color: '#1f4d36' }}>{rem} min</span>
          <button className="btn gho sq" aria-label="Reminder 5 minutes later" onClick={() => setRem(Math.min(cls - 5, rem + 5))}>+</button>
        </div>
        <div className="row" style={{ gap: 10 }}>
          <span style={{ fontSize: 14, color: '#4d5c54' }}>Close after</span>
          <button className="btn gho sq" aria-label="Close 15 minutes earlier" onClick={() => setCls(Math.max(rem + 5, cls - 15))}>−</button>
          <span className="serif" style={{ minWidth: 76, textAlign: 'center', fontSize: 22, color: '#1f4d36' }}>{cls} min</span>
          <button className="btn gho sq" aria-label="Close 15 minutes later" onClick={() => setCls(cls + 15)}>+</button>
        </div>
        {maxClose > 105
          ? <span className="pill warn" style={{ padding: '8px 14px' }}>Some invites run past 2 hours, so the founder report will show a 2:00 snapshot</span>
          : <span className="pill ok" style={{ padding: '8px 14px' }}>Everything closes within 2 hours</span>}
      </section>

      <section className="grid2" style={{ marginTop: 20 }}>
        <div className="card" style={{ padding: 24 }}>
          <div className="row" style={{ gap: 6, padding: 4, background: '#eef1ec', borderRadius: 999, width: 'fit-content', marginBottom: 18 }}>
            <button className={`btn sm ${tab === 'upload' ? 'pri' : ''}`} onClick={() => setTab('upload')}>Upload Excel</button>
            <button className={`btn sm ${tab === 'manual' ? 'pri' : ''}`} onClick={() => setTab('manual')}>Add manually</button>
          </div>
          {tab === 'upload' ? (
            <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const file = e.dataTransfer.files[0]; if (file) upload(file); }}
              style={{ display: 'block', cursor: 'pointer', border: `1.5px dashed ${drag ? '#1f4d36' : '#9fbfa8'}`, borderRadius: 18, padding: 30, textAlign: 'center', background: 'linear-gradient(180deg,rgba(227,239,228,.6),rgba(255,255,255,.4))' }}>
              <input type="file" accept=".xlsx" style={{ display: 'none' }} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = ''; }} />
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#3e7d5a" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
              <p style={{ margin: '10px 0 4px', fontWeight: 500 }}>{busy ? 'Reading the file…' : 'Drop your roster here or click to choose'}</p>
              <p style={{ margin: 0, fontSize: 14, color: '#5d6b63' }}>{fileName ? `${fileName} · ${rows.length} invitations` : 'Glowleaf template · Creators and Invitations sheets'}</p>
            </label>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
              {f('name', 'Creator name')}{f('email', 'Creator email', 'name@email.com')}{f('niche', 'Niche', 'Skincare')}
              {f('std', 'Standard fee (₹)', '10000', 'numeric')}{f('max', 'Max fee (₹)', '14000', 'numeric')}{f('campaign', 'Campaign', 'Glow Serum Launch')}
              {f('deliverables', 'Deliverables', '1 Reel and 2 Stories')}{f('deadline', 'Post by', '2026-12-15')}{f('manager', 'Manager email')}
              <div style={{ gridColumn: '1/-1', display: 'flex', justifyContent: 'flex-end' }}>
                <button className="btn pri" disabled={!form.name || !form.email} onClick={addManual}>Add to list</button>
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <b style={{ fontWeight: 500 }}>Roster check</b>
          {!rows.length && !fileErrors.length ? <p style={{ margin: 0, color: '#5d6b63' }}>Upload a file or add a creator to see the checks.</p>
            : errors.length ? (
              <div className="bad" style={{ borderRadius: 16, padding: 16 }}>
                <div style={{ fontWeight: 500, marginBottom: 6 }}>{errors.length} problem{errors.length > 1 ? 's' : ''} found. Sending is locked</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{errors.slice(0, 12).map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            ) : (
              <div className="ok" style={{ borderRadius: 16, padding: 16 }}>
                <div style={{ fontWeight: 500 }}>All {rows.length} invitations passed the checks</div>
                <div style={{ fontSize: 14 }}>Every creator has an email, fees make sense, and each invite has a manager email.</div>
              </div>
            )}
          <div className="row" style={{ marginTop: 'auto', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 14, color: '#5d6b63' }}>{rows.length} emails ready{!data?.gmail ? ' · connect Gmail first' : ''}</span>
            <button className="btn pri" disabled={!canSend} onClick={() => setConfirm(true)}>{busy ? 'Working…' : 'Review and send'}</button>
          </div>
        </div>
      </section>

      <section className="card" style={{ marginTop: 20, padding: '8px 0 4px' }}>
        <div className="row" style={{ justifyContent: 'space-between', padding: '14px 24px' }}>
          <b style={{ fontWeight: 500 }}>Invitations in order</b>
          <span style={{ fontSize: 13, color: '#5d6b63' }}>Click a timer to change it for that invite only</span>
        </div>
        {!rows.length ? <p className="empty">No invitations yet.</p> : (
          <div className="scroll">
            <table className="tbl" style={{ minWidth: 980 }}>
              <thead><tr><th style={{ paddingLeft: 24 }}>Invite</th><th>Creator</th><th>Email</th><th className="num">Standard</th><th className="num">Max</th><th>Deliverables</th><th>Post by</th><th>Reminder · close</th><th aria-label="Remove" /></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const tm = timerOf(r); const custom = r.reminder_min != null || r.close_min != null;
                  return (
                    <tr key={r.invite_code}>
                      <td style={{ paddingLeft: 24, fontWeight: 500, color: '#1f4d36', whiteSpace: 'nowrap' }}>{r.invite_code}</td>
                      <td><span className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><Avatar name={r.name} />{r.name || '—'}</span></td>
                      <td style={{ color: '#4d5c54' }}>{r.email || <span className="pill bad">missing</span>}</td>
                      <td className="num">{inr(r.standard_fee)}</td><td className="num">{inr(r.max_fee)}</td>
                      <td style={{ color: '#4d5c54' }}>{r.deliverables}</td><td style={{ whiteSpace: 'nowrap' }}>{r.post_deadline}</td>
                      <td>
                        {editing === r.invite_code ? (
                          <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            <input aria-label="Reminder minutes" value={tm.r} onChange={(e) => setRowTimer(r.invite_code, 'reminder_min', e.target.value)} style={{ width: 64, minHeight: 36, padding: '0 8px', border: '1px solid #9fbfa8', borderRadius: 10 }} />
                            <input aria-label="Close minutes" value={tm.c} onChange={(e) => setRowTimer(r.invite_code, 'close_min', e.target.value)} style={{ width: 64, minHeight: 36, padding: '0 8px', border: '1px solid #9fbfa8', borderRadius: 10 }} />
                            <button className="btn pri sm" onClick={() => setEditing(null)}>Done</button>
                          </span>
                        ) : (
                          <button className="btn sm" style={{ background: custom ? '#fbecd7' : '#eef5ee', color: '#1f4d36', border: '1px solid #d5e2d7' }} onClick={() => setEditing(r.invite_code)}>{tm.r} · {tm.c} min{custom ? ' · custom' : ''}</button>
                        )}
                      </td>
                      <td><button className="btn gho sm" aria-label={`Remove ${r.invite_code}`} onClick={() => setRows(rows.filter((x) => x.invite_code !== r.invite_code))}>×</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {confirm && (
        <div className="modal" role="dialog" aria-modal="true" aria-labelledby="cf-title">
          <div className="card" style={{ width: 'min(100%,460px)', padding: 28, background: 'rgba(255,255,255,.97)' }}>
            <h2 id="cf-title" className="serif" style={{ margin: '0 0 8px', fontSize: 28 }}>Send {rows.length} invitations?</h2>
            <p style={{ margin: '0 0 18px', color: '#4d5c54' }}>Each creator gets their standard fee from {data?.gmail?.email}. Reminders and close times follow the timers in the list.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn gho" onClick={() => setConfirm(false)}>Not yet</button>
              <button className="btn pri" onClick={send}>Confirm and send</button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
