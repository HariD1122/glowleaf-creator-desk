import { NextResponse } from 'next/server';
import { db, logEvent } from '@/lib/db';
import { validateRows } from '@/lib/roster';
import { isBlocked } from '@/lib/engine';
import { sendStandardOffer as sendOffer } from '@/lib/outreach';
import { gmailAccount } from '@/lib/gmail';
import type { Creator, Invitation, RosterRow } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** Create the campaign and send every opening offer. Called only after the manager confirms. */
export async function POST(req: Request) {
  const { rows, reminder, close } = (await req.json()) as { rows: RosterRow[]; reminder: number; close: number };
  const errors = validateRows(rows || []);
  const rem = Math.max(5, Math.round(Number(reminder) || 45));
  const cls = Math.max(rem + 5, Math.round(Number(close) || 90));
  for (const r of rows || []) {
    const rr = r.reminder_min ?? rem, cc = r.close_min ?? cls;
    if (!(rr > 0) || !(cc > rr)) errors.push(`${r.invite_code}: close time must be after the reminder time.`);
  }
  if (errors.length) return NextResponse.json({ errors }, { status: 400 });
  if (!(await gmailAccount())) return NextResponse.json({ errors: ['Connect Gmail first, so the emails can be sent from your address.'] }, { status: 400 });

  const d = db();
  const { data: camp, error } = await d.from('campaigns').insert({ name: rows[0].campaign_title, default_reminder_min: rem, default_close_min: cls, status: 'active', sent_at: new Date().toISOString() }).select().single();
  if (error) return NextResponse.json({ errors: [error.message] }, { status: 500 });

  const uniq = new Map<string, RosterRow>();
  rows.forEach((r) => uniq.set(r.creator_id, r));
  await d.from('creators').insert([...uniq.values()].map((r) => ({ campaign_id: camp.id, creator_id: r.creator_id, name: r.name, email: r.email.trim().toLowerCase(), niche: r.niche || null, standard_fee: r.standard_fee, max_fee: r.max_fee })));
  const { data: invs, error: e2 } = await d.from('invitations').insert(rows.map((r) => ({
    campaign_id: camp.id, invite_code: r.invite_code, creator_id: r.creator_id, campaign_title: r.campaign_title, deliverables: r.deliverables,
    post_deadline: r.post_deadline, manager_email: r.manager_email, reminder_min: r.reminder_min ?? rem, close_min: r.close_min ?? cls
  }))).select();
  if (e2) return NextResponse.json({ errors: [e2.message] }, { status: 500 });
  await logEvent('campaign_started', { count: invs!.length }, undefined, camp.id);

  const results: { invite: string; ok: boolean; error?: string }[] = [];
  for (const inv of invs as Invitation[]) {
    const r = rows.find((x) => x.invite_code === inv.invite_code)!;
    const c: Creator = { campaign_id: camp.id, creator_id: r.creator_id, name: r.name, email: r.email.trim().toLowerCase(), niche: r.niche, standard_fee: r.standard_fee, max_fee: r.max_fee };
    try {
      if (await isBlocked(c.email)) {
        await d.from('invitations').update({ state: 'final', final_status: 'DECLINED', note: 'Opted out earlier: not contacted', closed_at: new Date().toISOString() }).eq('id', inv.id);
        results.push({ invite: inv.invite_code, ok: true, error: 'opted out earlier' });
        continue;
      }
      await sendOffer(inv, c);
      results.push({ invite: inv.invite_code, ok: true });
    } catch (e) {
      await logEvent('send_error', { error: String(e) }, inv.id, camp.id);
      results.push({ invite: inv.invite_code, ok: false, error: String(e).slice(0, 200) });
    }
  }
  return NextResponse.json({ campaignId: camp.id, results });
}
