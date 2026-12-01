import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { managerReply } from '@/lib/engine';
import type { Creator, Invitation } from '@/lib/types';

export const runtime = 'nodejs';

/** Confirm & send, or drop, an email held by the fee guard. Edit = drop + resubmit from the Inbox. */
export async function POST(req: Request) {
  const { id, action } = await req.json();
  const { data: h } = await db().from('held_emails').select('*').eq('id', id).eq('status', 'pending').single();
  if (!h) return NextResponse.json({ error: 'Held email not found.' }, { status: 404 });
  if (action === 'drop' || action === 'edit') {
    await db().from('held_emails').update({ status: 'dropped' }).eq('id', id);
    return NextResponse.json({ ok: true, body: h.body, fee: h.fee });
  }
  const { data: inv } = await db().from('invitations').select('*').eq('id', h.invitation_id).single();
  const { data: c } = await db().from('creators').select('*').eq('campaign_id', inv!.campaign_id).eq('creator_id', inv!.creator_id).single();
  // Claim the held email first, so a double click or two people can never send it twice.
  const { data: claimed } = await db().from('held_emails').update({ status: 'sent' }).eq('id', id).eq('status', 'pending').select();
  if (!claimed?.length) return NextResponse.json({ error: 'This email was already handled.' }, { status: 409 });
  try {
    await managerReply(inv as Invitation, c as Creator, h.body, h.fee, true);
    return NextResponse.json({ ok: true });
  } catch (e) {
    await db().from('held_emails').update({ status: 'pending' }).eq('id', id);
    return NextResponse.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
