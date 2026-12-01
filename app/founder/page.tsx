'use client';
import { Shell, useLive, CountUp, inr, stageOf, statusLabel, t, type InvT } from '@/components/ui';

const fmtDur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };

export default function FounderPage() {
  const { data, loaded } = useLive(10000);
  const live = (data?.invitations || []).filter((i) => i.state !== 'draft');
  const camp = data?.campaign;
  const snap = data?.snapshot;
  // Past 2 hours and still open at the snapshot → show the 2:00 picture
  const useSnap = !!snap && !!camp && (!camp.closed_at || new Date(camp.closed_at) > new Date(snap.taken_at));
  const invs: InvT[] = useSnap
    ? live.map((i) => ({ ...i, ...(snap!.data.invitations.find((s) => s.invite_code === i.invite_code) || {}) }) as InvT)
    : live;
  const stage = (i: InvT) => statusLabel(stageOf(i));
  const count = (k: string) => invs.filter((i) => stage(i) === k || (k === 'No response' && stage(i) === 'ID not found')).length;
  const conf = invs.filter((i) => i.final_status === 'CONFIRMED');
  const agreed = conf.reduce((a, i) => a + (i.final_fee || 0), 0);
  const maxT = conf.reduce((a, i) => a + (i.creator?.max_fee || 0), 0);
  const settled = invs.filter((i) => ['Confirmed', 'Declined', 'No response', 'ID not found'].includes(stage(i))).length;
  const lastClose = invs.map((i) => i.closed_at).filter(Boolean).sort().slice(-1)[0];
  const tiles: [string, number, string, string][] = [['Invited', invs.length, '#eef5ee', '#1f4d36'], ['Confirmed', count('Confirmed'), '#dcefe2', '#14532d'], ['Declined', count('Declined'), '#f6e1dd', '#7f1d1a'], ['No response', count('No response'), '#ecebe7', '#3f3e3a'], ['In progress', count('In progress'), '#fdf1dc', '#7a4b0c'], ['With manager', count('With manager'), '#fbe6d6', '#7c3a13']];

  return (
    <Shell lastTick={data?.lastTick} needsYou={live.filter((i) => i.state === 'needs_manager').length}>
      <div className="row noprint" style={{ justifyContent: 'space-between', padding: '10px 0 22px' }}>
        <p style={{ margin: 0, fontSize: 15, color: '#4d5c54', maxWidth: 640 }}>A one-page summary to share with the founder. Export it as a PDF. Nothing is emailed.</p>
        <button className="btn pri" onClick={() => window.print()}>Download PDF</button>
      </div>
      {!camp ? <div className="card empty">{loaded ? 'Send a campaign to build the founder report.' : 'Loading…'}</div> : (
        <article style={{ maxWidth: 920, margin: '0 auto', background: '#fffdf9', borderRadius: 10, boxShadow: '0 1px 0 #ece6da, 0 40px 80px -40px rgba(31,61,43,.45)', padding: 'clamp(28px,5vw,56px)' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: 22, borderBottom: '1px solid #ece6da' }}>
            <div>
              <div className="serif" style={{ fontSize: 18, color: '#1f4d36' }}>Glowleaf</div>
              <h1 className="serif" style={{ margin: '14px 0 6px', fontSize: 'clamp(28px,3.6vw,40px)', lineHeight: 1.08 }}>{camp.name}: {settled} of {invs.length} creators settled</h1>
              <div style={{ fontSize: 14, color: '#5d6b63' }}>Founder report · {new Date(camp.sent_at || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · offers sent {t(camp.sent_at)}</div>
            </div>
            {useSnap ? <span className="pill prog" style={{ padding: '8px 14px', fontSize: 13 }}>Snapshot at 2:00 · {t(snap!.taken_at)}</span> : <span className="pill ok" style={{ padding: '8px 14px', fontSize: 13 }}>{camp.status === 'closed' ? 'Final' : 'Live'}</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 12, margin: '26px 0' }}>
            {tiles.map(([l, n, bg, fg]) => <div key={l} style={{ background: bg, borderRadius: 16, padding: 16, color: fg }}><div style={{ fontSize: 13 }}>{l}</div><div className="serif" style={{ fontSize: 38, lineHeight: 1.1 }}><CountUp value={n} /></div></div>)}
          </div>
          <div className="grid2" style={{ marginBottom: 28 }}>
            <div>
              <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Spend on confirmed creators</h2>
              <div style={{ fontSize: 14 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}><span>Agreed</span><b>{inr(agreed)}</b></div>
                <div style={{ height: 12, borderRadius: 999, background: '#eef1ec', margin: '6px 0 12px', overflow: 'hidden' }}><div style={{ height: '100%', width: `${maxT ? Math.round((agreed / maxT) * 100) : 0}%`, borderRadius: 999, background: 'linear-gradient(90deg,#3e7d5a,#1f4d36)', transition: 'width 1.2s' }} /></div>
                <div className="row" style={{ justifyContent: 'space-between' }}><span>Approved max</span><b>{inr(maxT)}</b></div>
                <div style={{ height: 12, borderRadius: 999, background: '#e9b8a8', marginTop: 6 }} />
              </div>
              <p style={{ margin: '12px 0 0', fontSize: 14, color: '#2c6447' }}>{inr(maxT - agreed)} saved against the approved max. No deal closed above its limit.</p>
            </div>
            <div>
              <h2 style={{ margin: '0 0 12px', fontSize: 16 }}>Time and attention</h2>
              <div style={{ display: 'grid', gap: 10, fontSize: 14, color: '#4d5c54' }}>
                <div className="row" style={{ justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid #f0ebe1' }}><span>Time to settle {settled} creators</span><b style={{ color: '#1f2a24' }}>{camp.sent_at && lastClose ? fmtDur(new Date(lastClose).getTime() - new Date(camp.sent_at).getTime()) : '–'}</b></div>
                <div className="row" style={{ justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid #f0ebe1' }}><span>Replies handled automatically</span><b style={{ color: '#1f2a24' }}>{(data?.events || []).filter((e) => e.event === 'decision' && (e.detail as { enforced?: { action?: string } }).enforced?.action !== 'ESCALATE').length}</b></div>
                <div className="row" style={{ justifyContent: 'space-between' }}><span>Decisions waiting on the manager</span><b style={{ color: '#1f2a24' }}>{live.filter((i) => i.state === 'needs_manager').length}</b></div>
              </div>
            </div>
          </div>
          <h2 style={{ margin: '0 0 10px', fontSize: 16 }}>Every creator{useSnap ? ' at 2:00' : ''}</h2>
          <div className="scroll">
            <table className="tbl" style={{ minWidth: 640 }}>
              <thead><tr><th style={{ paddingLeft: 0 }}>Invite</th><th>Creator</th><th>Stage</th><th className="num">Fee</th><th>Note</th></tr></thead>
              <tbody>{invs.map((i) => { const s = stage(i); const cls = s === 'Confirmed' ? 'ok' : s === 'Declined' ? 'bad' : s === 'No response' || s === 'ID not found' ? 'neu' : s === 'With manager' ? 'warn' : 'prog'; return (
                <tr key={i.id}><td style={{ paddingLeft: 0, fontWeight: 500, color: '#1f4d36' }}>{i.invite_code}</td><td style={{ whiteSpace: 'nowrap' }}>{i.creator?.name}</td><td><span className={`pill ${cls}`}>{s}</span></td><td className="num">{i.final_status === 'CONFIRMED' ? inr(i.final_fee) : '–'}</td><td style={{ color: '#4d5c54' }}>{i.note || i.ai_summary || stageOf(i).label}</td></tr>); })}</tbody>
            </table>
          </div>
          {useSnap && <p style={{ margin: '22px 0 0', fontSize: 13, color: '#6b746e' }}>Some invites had timers running past 2 hours, so they are shown as they stood at the 2-hour mark.</p>}
        </article>
      )}
    </Shell>
  );
}
