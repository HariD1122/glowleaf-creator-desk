import { NextRequest, NextResponse } from 'next/server';
import { exchangeCode, appUrl } from '@/lib/gmail';
import { logEvent } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const expected = req.cookies.get('gl_oauth_state')?.value;
  if (!code || !state || state !== expected) return NextResponse.redirect(`${appUrl()}/?gmail=error`);
  try {
    const email = await exchangeCode(code);
    await logEvent('gmail_connected', { email });
    const res = NextResponse.redirect(`${appUrl()}/?gmail=connected`);
    res.cookies.delete('gl_oauth_state');
    return res;
  } catch (e) {
    await logEvent('gmail_error', { error: String(e) });
    return NextResponse.redirect(`${appUrl()}/?gmail=error`);
  }
}
