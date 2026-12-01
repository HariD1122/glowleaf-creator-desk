import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { authUrl } from '@/lib/gmail';

export const runtime = 'nodejs';

export async function GET() {
  const state = crypto.randomBytes(16).toString('hex');
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set('gl_oauth_state', state, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 600, path: '/' });
  return res;
}
