import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

/**
 * "Clear data": deletes every campaign with its creators, invitations, emails, held drafts and snapshots,
 * plus the activity log. Keeps the Gmail connection and the opt-out list (creators who asked not to be emailed).
 */
export async function POST(req: Request) {
  const { confirm } = await req.json().catch(() => ({}));
  if (confirm !== 'CLEAR') return NextResponse.json({ error: 'Confirmation missing.' }, { status: 400 });
  const d = db();
  const { error } = await d.from('campaigns').delete().not('id', 'is', null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await d.from('event_log').delete().not('id', 'is', null);
  await d.from('app_meta').delete().eq('key', 'last_tick');
  return NextResponse.json({ ok: true });
}
