'use client';
import { useState } from 'react';
import { Shell, useLive, CountUp, Avatar, Trail, stageOf } from '@/components/ui';

const STAGES = [
  { key: 'all', label: 'Invited', bg: '#e8efe8', fg: '#3e7d5a', ink: '#1f4d36' },
  { key: 'wait', label: 'Awaiting reply', bg: '#eef1f4', fg: '#5b6f84', ink: '#2f4357' },
  { key: 'neg', label: 'Negotiating', bg: '#fdf1dc', fg: '#d68c28', ink: '#7a4b0c' },
  { key: 'you', label: 'With manager', bg: '#fbe6d6', fg: '#c8662f', ink: '#7c3a13' },
  { key: 'done', label: 'Confirmed', bg: '#dcefe2', fg: '#2c8a55', ink: '#14532d' },
  { key: 'dec', label: 'Declined', bg: '#f6e1dd', fg: '#b3443a', ink: '#7f1d1a' },
  { key: 'none', label: 'No response', bg: '#ecebe7', fg: '#7c7a72', ink: '#3f3e3a' }
];

export default function FunnelPage() {
  const { data, loaded } = useLive(10000);
  const invs = (data?.invitations || []).filter((i) => i.state !== 'draft');
  const [sel, setSel] = useState<string | null>(null);
  const cur = invs.find((i) => i.id === sel) || invs[0];
  const st = cur ? stageOf(cur) : null;

  return (
    <Shell lastTick={data?.lastTick} needsYou={invs.filter((i) => i.state === 'needs_manager').length}>
      <section className="hero"><div>
        <p className="eyebrow">{data?.campaign ? `${data.campaign.name} · ${invs.length} creators` : loaded ? 'No campaign yet' : 'Loading…'}</p>
        <h1 className="title">Where every creator stands</h1>
      </div></section>

      <section className="card" style={{ padding: 22 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10 }}>
          {STAGES.map((s, k) => {
            const people = s.key === 'all' ? [] : invs.filter((i) => stageOf(i).key === s.key);
            const n = s.key === 'all' ? invs.length : people.length;
            const pct = invs.length ? Math.round((n / invs.length) * 100) : 0;
            return (
              <div key={s.key} className="rise" style={{ animationDelay: `${k * 0.07}s`, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ position: 'relative', height: 112, borderRadius: 18, background: s.bg, overflow: 'hidden', boxShadow: `inset 0 1px 0 rgba(255,255,255,.6), 0 16px 30px -18px ${s.fg}` }}>
                  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${pct}%`, background: s.fg, opacity: 0.22, transition: 'height 1.2s cubic-bezier(.2,.8,.2,1)' }} />
                  <div style={{ position: 'relative', padding: '14px 16px', color: s.ink }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{s.label}</div>
                    <div className="serif" style={{ fontSize: 44, lineHeight: 1.1 }}><CountUp value={n} /></div>
                  </div>
                </div>
                {people.map((p) => (
                  <button key={p.id} onClick={() => setSel(p.id)} className="row" style={{ gap: 8, flexWrap: 'nowrap', minHeight: 44, padding: '6px 10px', borderRadius: 14, cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left', border: `1px solid ${cur?.id === p.id ? '#3e7d5a' : '#e3e8e2'}`, background: cur?.id === p.id ? '#f1f7f1' : '#fff' }}>
                    <Avatar name={p.creator?.name} />
                    <span><span style={{ display: 'block', fontSize: 13, fontWeight: 500 }}>{p.creator?.name}</span><span style={{ display: 'block', fontSize: 12, color: '#5d6b63' }}>{p.invite_code}</span></span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </section>

      {cur && st && (
        <section className="row" style={{ marginTop: 20, alignItems: 'flex-start', gap: 20 }}>
          <div className="card" style={{ flex: '999 1 560px', padding: 24 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
              <div><div className="serif" style={{ fontSize: 26 }}>{cur.creator?.name}</div><div style={{ fontSize: 14, color: '#5d6b63' }}>{cur.invite_code} · email trail</div></div>
              <span className={`pill ${st.cls}`} style={{ fontSize: 13, padding: '6px 14px' }}>{st.label}</span>
            </div>
            <Trail msgs={(data?.messages || []).filter((m) => m.invitation_id === cur.id)} name={cur.creator?.name || 'Creator'} />
          </div>
          <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card" style={{ padding: 22, background: 'linear-gradient(160deg,rgba(227,239,228,.9),rgba(255,255,255,.75))' }}>
              <div style={{ fontSize: 13, color: '#3e7d5a', fontWeight: 500, marginBottom: 6 }}>What happened</div>
              <div className="serif" style={{ fontSize: 22, lineHeight: 1.3, color: '#1f4d36' }}>{cur.note || cur.ai_summary || 'Offer sent, waiting for a reply.'}</div>
            </div>
            <div className="card" style={{ padding: '18px 22px', fontSize: 14, color: '#4d5c54' }}>Every email is saved to Supabase. Concluded campaigns clear 14 days after they close.</div>
          </div>
        </section>
      )}
      {loaded && !invs.length && <div className="card empty" style={{ marginTop: 20 }}>Send a campaign from the Setup page to see the funnel.</div>}
    </Shell>
  );
}
