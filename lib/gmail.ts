import { db } from './db';
import { decrypt, encrypt } from './crypto';

const SCOPES = ['https://www.googleapis.com/auth/gmail.modify'];
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function appUrl() {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
}
const redirectUri = () => `${appUrl()}/api/gmail/callback`;

export function authUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function exchangeCode(code: string) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code'
    })
  });
  const j = await r.json();
  if (!r.ok || !j.refresh_token) throw new Error(`Google sign-in failed: ${j.error_description || j.error || 'no refresh token returned'}`);
  const access = j.access_token as string;
  const prof = await fetch(`${GMAIL}/profile`, { headers: { Authorization: `Bearer ${access}` } }).then((x) => x.json());
  await db().from('gmail_account').upsert({ id: 1, email: prof.emailAddress, refresh_token_enc: encrypt(j.refresh_token), updated_at: new Date().toISOString() });
  return prof.emailAddress as string;
}

let cached: { token: string; exp: number; email: string } | null = null;

export async function gmailAccount(): Promise<{ email: string } | null> {
  const { data } = await db().from('gmail_account').select('email').eq('id', 1).maybeSingle();
  return data ? { email: data.email } : null;
}

async function accessToken(): Promise<{ token: string; email: string }> {
  if (cached && cached.exp > Date.now() + 60_000) return cached;
  const { data } = await db().from('gmail_account').select('email, refresh_token_enc').eq('id', 1).maybeSingle();
  if (!data) throw new Error('Gmail is not connected yet. Use "Connect Gmail" on the Setup page.');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      refresh_token: decrypt(data.refresh_token_enc),
      grant_type: 'refresh_token'
    })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Gmail access expired or was revoked (${j.error}). Reconnect Gmail on the Setup page.`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3000) * 1000, email: data.email };
  return cached;
}

/** Read-only Gmail API call (used by bounce detection). */
export async function gmailGet(path: string) { return api(path); }

async function api(path: string, init: RequestInit = {}) {
  const { token } = await accessToken();
  const r = await fetch(`${GMAIL}${path}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  const j = await r.json();
  if (!r.ok) throw new Error(`Gmail API ${path}: ${j.error?.message || r.status}`);
  return j;
}

const b64url = (s: string) => Buffer.from(s, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodeHeader = (s: string) => (/^[\x00-\x7F]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);

export interface SendResult { id: string; threadId: string; rfcId: string | null }

export async function sendMail(opts: { to: string; subject: string; body: string; threadId?: string | null; inReplyTo?: string | null }): Promise<SendResult> {
  const { email } = await accessToken();
  const headers = [
    `From: Team Glowleaf <${email}>`,
    `To: ${opts.to}`,
    `Subject: ${encodeHeader(opts.subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit'
  ];
  if (opts.inReplyTo) headers.push(`In-Reply-To: ${opts.inReplyTo}`, `References: ${opts.inReplyTo}`);
  const raw = b64url(headers.join('\r\n') + '\r\n\r\n' + opts.body);
  const sent = await api('/messages/send', { method: 'POST', body: JSON.stringify({ raw, ...(opts.threadId ? { threadId: opts.threadId } : {}) }) });
  let rfcId: string | null = null;
  try {
    const m = await api(`/messages/${sent.id}?format=metadata&metadataHeaders=Message-Id`);
    rfcId = header(m.payload, 'Message-Id');
  } catch { /* not critical */ }
  return { id: sent.id, threadId: sent.threadId, rfcId };
}

interface Part { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] }

function header(payload: Part, name: string): string | null {
  const h = payload?.headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h ? h.value : null;
}

function plainText(p: Part): string {
  if (p.mimeType === 'text/plain' && p.body?.data) return Buffer.from(p.body.data, 'base64').toString('utf8');
  for (const c of p.parts || []) { const t = plainText(c); if (t) return t; }
  if (p.mimeType === 'text/html' && p.body?.data) return Buffer.from(p.body.data, 'base64').toString('utf8').replace(/<[^>]+>/g, ' ');
  return '';
}

/** Strip quoted history so only the creator's new words remain. */
export function stripQuoted(text: string) {
  const lines = text.replace(/\r/g, '').split('\n');
  const out: string[] = [];
  for (const l of lines) {
    if (/^On .+wrote:$/.test(l.trim()) || /^-{2,}\s*Original Message/i.test(l) || /^From: .+/.test(l)) break;
    if (l.trim().startsWith('>')) continue;
    out.push(l);
  }
  return out.join('\n').trim().slice(0, 4000);
}

export interface InboundMessage { id: string; rfcId: string | null; from: string; text: string; at: string }

/** New messages in a thread that were not sent by us. */
export async function threadInbound(threadId: string): Promise<InboundMessage[]> {
  const { email } = await accessToken();
  const t = await api(`/threads/${threadId}?format=full`);
  const res: InboundMessage[] = [];
  for (const m of t.messages || []) {
    const from = header(m.payload, 'From') || '';
    if (from.toLowerCase().includes(email.toLowerCase())) continue;
    if ((m.labelIds || []).includes('SENT')) continue;
    res.push({ id: m.id, rfcId: header(m.payload, 'Message-Id'), from, text: stripQuoted(plainText(m.payload)), at: new Date(Number(m.internalDate)).toISOString() });
  }
  return res;
}
