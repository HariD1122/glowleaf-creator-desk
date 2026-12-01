import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { gmailAccount } from '@/lib/gmail';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Everything the pages need for the latest campaign. */
export async function GET() {
  const d = db();
  const [{ data: camp }, gmail, { data: meta }] = await Promise.all([
    d.from('campaigns').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    gmailAccount().catch(() => null),
    d.from('app_meta').select('value').eq('key', 'last_tick').maybeSingle()
  ]);
  if (!camp) return NextResponse.json({ campaign: null, gmail, lastTick: meta?.value ?? null, invitations: [], messages: [], held: [], snapshot: null, events: [] });
  const [{ data: invs }, { data: creators }, { data: snap }, { data: events }] = await Promise.all([
    d.from('invitations').select('*').eq('campaign_id', camp.id).order('invite_code'),
    d.from('creators').select('*').eq('campaign_id', camp.id),
    d.from('founder_snapshots').select('*').eq('campaign_id', camp.id).maybeSingle(),
    d.from('event_log').select('event, detail, at, invitation_id').eq('campaign_id', camp.id).order('at', { ascending: false }).limit(500)
  ]);
  const ids = (invs || []).map((i) => i.id);
  const [{ data: msgs }, { data: held }] = await Promise.all([
    ids.length ? d.from('messages').select('id, invitation_id, direction, kind, body, ai_intent, ai_reason, at').in('invitation_id', ids).order('at') : Promise.resolve({ data: [] }),
    ids.length ? d.from('held_emails').select('*').in('invitation_id', ids).eq('status', 'pending') : Promise.resolve({ data: [] })
  ]);
  const cMap = new Map((creators || []).map((c) => [c.creator_id, c]));
  const invitations = (invs || []).map((i) => ({ ...i, creator: cMap.get(i.creator_id) }));
  return NextResponse.json({ campaign: camp, gmail, lastTick: meta?.value ?? null, invitations, messages: msgs || [], held: held || [], snapshot: snap, events: events || [] });
}
