import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { runTickWithBounces as runTick } from '@/lib/bounce';

export const runtime = 'nodejs';
export const maxDuration = 300;

/** "Check now" button: same as the scheduled check, limited to once a minute. */
export async function POST() {
  const { data } = await db().from('app_meta').select('value').eq('key', 'last_tick').maybeSingle();
  if (data?.value && Date.now() - new Date(data.value).getTime() < 60_000) return NextResponse.json({ ok: true, skipped: 'checked less than a minute ago' });
  return NextResponse.json(await runTick());
}
