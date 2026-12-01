import { NextRequest, NextResponse } from 'next/server';
import { runTickWithBounces as runTick } from '@/lib/bounce';
import { safeEqual } from '@/lib/crypto';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET || '';
  const got = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '') || req.headers.get('x-cron-secret') || '';
  if (!secret || !safeEqual(got, secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json(await runTick());
}
export const GET = handle;
export const POST = handle;
