import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { managerReply } from '@/lib/engine';
import type { Creator, Invitation } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const { invitationId, body, fee, force } = await req.json();
  if (!body || String(body).trim().length < 2) return NextResponse.json({ error: 'Write a message first.' }, { status: 400 });
  const { data: inv } = await db().from('invitations').select('*').eq('id', invitationId).single();
  if (!inv) return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
  const { data: c } = await db().from('creators').select('*').eq('campaign_id', inv.campaign_id).eq('creator_id', inv.creator_id).single();
  const feeN = fee === '' || fee == null ? null : Math.round(Number(String(fee).replace(/[^\d.]/g, '')));
  try {
    return NextResponse.json(await managerReply(inv as Invitation, c as Creator, String(body), feeN && feeN > 0 ? feeN : null, !!force));
  } catch (e) {
    return NextResponse.json({ error: String(e instanceof Error ? e.message : e) }, { status: 500 });
  }
}
