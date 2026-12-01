'use client';
import { useState } from 'react';
import { Shell, useLive, inr, stageOf, statusLabel } from '@/components/ui';

const FILTERS = ['All', 'Confirmed', 'In progress', 'With manager', 'Declined', 'No response', 'ID not found'];
const label = statusLabel;

export default function ResultsPage() {
  const { data, loaded } = useLive(10000);
  const [f, setF] = useState('All');
  const invs = (data?.invitations || []).filter((i) => i.state !== 'draft');
  const rows = invs.filter((i) => f === 'All' || label(stageOf(i)) === f);
  const conf = invs.filter((i) => i.final_status === 'CONFIRMED');
  const total = conf.reduce((a, i) => a + (i.final_fee || 0), 0);
  const maxT = conf.reduce((a, i) => a + (i.creator?.max_fee || 0), 0);

  return (
    <Shell lastTick={data?.lastTick} needsYou={invs.filter((i) => i.state === 'needs_manager').length}>
      <section className="hero">
        <div><p className="eyebrow">{data?.campaign?.name || (loaded ? 'No campaign yet' : 'Loading…')}</p><h1 className="title">Results by creator</h1></div>
        <div className="row noprint">
          <a className="btn gho" href="/api/export">Excel</a>
          <button className="btn pri" onClick={() => window.print()}>Download PDF</button>
        </div>
      </section>
      <div className="row noprint" style={{ gap: 8, marginBottom: 16 }} role="group" aria-label="Filter by status">
        {FILTERS.map((x) => {
          const n = x === 'All' ? invs.length : invs.filter((i) => label(stageOf(i)) === x).length;
          return <button key={x} className="btn sm" onClick={() => setF(x)} style={{ minHeight: 40, background: f === x ? '#1f4d36' : '#fff', color: f === x ? '#fff' : '#1f4d36', border: `1px solid ${f === x ? '#1f4d36' : '#d9e4da'}` }}>{x} <span style={{ opacity: 0.7 }}>{n}</span></button>;
        })}
      </div>
      <section className="card" style={{ padding: '6px 0' }}>
        {!rows.length ? <p className="empty">{loaded ? 'Nothing to show yet.' : 'Loading…'}</p> : (
          <div className="scroll">
            <table className="tbl" style={{ minWidth: 1080 }}>
              <thead><tr style={{ background: 'rgba(238,245,238,.7)' }}><th style={{ paddingLeft: 24 }}>Invite</th><th>Creator</th><th className="num">Standard</th><th className="num">Max</th><th className="num">Agreed</th><th>Terms asked</th><th>Status</th><th style={{ paddingRight: 24 }}>Note</th></tr></thead>
              <tbody>
                {rows.map((i) => { const s = stageOf(i); return (
                  <tr key={i.id}>
                    <td style={{ paddingLeft: 24, fontWeight: 500, color: '#1f4d36', whiteSpace: 'nowrap' }}>{i.invite_code}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{i.creator?.name}</td>
                    <td className="num" style={{ color: '#4d5c54' }}>{inr(i.creator?.standard_fee)}</td>
                    <td className="num" style={{ color: '#4d5c54' }}>{inr(i.creator?.max_fee)}</td>
                    <td className="num" style={{ fontWeight: 500 }}>{i.final_status === 'CONFIRMED' ? inr(i.final_fee) : '–'}</td>
                    <td style={{ color: '#4d5c54' }}>{i.terms_asked || 'None'}</td>
                    <td><span className={`pill ${s.cls}`}>{label(s)}</span></td>
                    <td style={{ color: '#4d5c54', paddingRight: 24 }}>{i.note || i.ai_summary || 'Offer sent'}</td>
                  </tr>); })}
              </tbody>
              <tfoot><tr><td colSpan={4} style={{ paddingLeft: 24, fontWeight: 500 }}>Total agreed</td><td className="num" style={{ fontWeight: 500, color: '#1f4d36' }}>{inr(total)}</td><td colSpan={3} style={{ color: '#5d6b63' }}>{inr(maxT - total)} under the approved max for confirmed creators</td></tr></tfoot>
            </table>
          </div>
        )}
      </section>
    </Shell>
  );
}
