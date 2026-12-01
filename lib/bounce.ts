import { db, logEvent } from './db';
import { gmailGet, gmailAccount } from './gmail';
import { runTick } from './engine';

const BOUNCE_SUBJECT = /delivery status notification|undeliverable|delivery has failed|mail delivery (failed|subsystem)|address not found|returned mail|failure notice/i;

interface Hdr { name: string; value: string }
const h = (hs: Hdr[] | undefined, n: string) => hs?.find((x) => x.name.toLowerCase() === n.toLowerCase())?.value || '';

/**
 * Finds bounce notices (mailer-daemon / postmaster) in Gmail and flags the matching invitation
 * as "ID not found": no more emails, final status NO_RESPONSE with a clear note.
 */
export async function detectBounces(): Promise<string[]> {
  const out: string[] = [];
  const list = await gmailGet(`/messages?maxResults=50&q=${encodeURIComponent('from:(mailer-daemon OR postmaster) newer_than:3d')}`);
  const ids: { id: string; threadId: string }[] = list.messages || [];
  if (!ids.length) return out;

  const { data: seen } = await db().from('messages').select('gmail_message_id').in('gmail_message_id', ids.map((m) => m.id));
  const seenIds = new Set((seen || []).map((s) => s.gmail_message_id));

  for (const m of ids) {
    if (seenIds.has(m.id)) continue;
    const msg = await gmailGet(`/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=X-Failed-Recipients`);
    const hs: Hdr[] = msg.payload?.headers || [];
    const subject = h(hs, 'Subject'), from = h(hs, 'From').toLowerCase();
    if (!/mailer-daemon|postmaster/.test(from) && !BOUNCE_SUBJECT.test(subject)) continue;
    const failed = h(hs, 'X-Failed-Recipients').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

    // Match by Gmail thread first, then by the failed address
    let { data: inv } = await db().from('invitations').select('*').eq('gmail_thread_id', m.threadId).maybeSingle();
    if (!inv && failed.length) {
      const { data: cs } = await db().from('creators').select('campaign_id, creator_id').in('email', failed);
      if (cs?.length) {
        const { data: invs } = await db().from('invitations').select('*').eq('campaign_id', cs[0].campaign_id).eq('creator_id', cs[0].creator_id).limit(1);
        inv = invs?.[0] ?? null;
      }
    }
    if (!inv || inv.bounced) continue;

    await db().from('messages').insert({ invitation_id: inv.id, direction: 'in', kind: 'bounce', subject, body: `Delivery failed: ${subject || 'address not found'}`, gmail_message_id: m.id, at: new Date(Number(msg.internalDate) || Date.now()).toISOString() });
    await db().from('invitations').update({ bounced: true, state: 'final', final_status: 'NO_RESPONSE', final_fee: null, note: 'ID not found: the email bounced. Check the address.', ai_summary: 'Email address not found, so the creator never received the invitation.', closed_at: new Date().toISOString() }).eq('id', inv.id);
    await logEvent('bounced', { subject, failed }, inv.id, inv.campaign_id);
    out.push(`${inv.invite_code}: ID not found`);
  }
  return out;
}

const LOCK_KEY = 'tick_lock';
const LOCK_STALE_MIN = 6;

/** Atomically claim the check so the 10-minute job and "Check now" never run at the same time. */
async function claimTick(): Promise<boolean> {
  const d = db();
  await d.from('app_meta').upsert({ key: LOCK_KEY, value: '' }, { onConflict: 'key', ignoreDuplicates: true });
  const stale = new Date(Date.now() - LOCK_STALE_MIN * 60_000).toISOString();
  const { data } = await d.from('app_meta').update({ value: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('key', LOCK_KEY).or(`value.eq.,value.is.null,value.lt.${stale}`).select();
  return !!data?.length;
}
async function releaseTick() { await db().from('app_meta').update({ value: '' }).eq('key', LOCK_KEY); }

/** The scheduled check: bounces first (so they are never read as replies), then replies and timers. */
export async function runTickWithBounces() {
  if (!(await gmailAccount())) return { ok: false, reason: 'Gmail not connected' };
  if (!(await claimTick())) return { ok: true, skipped: 'another check is already running', results: [] as string[] };
  try {
    let bounces: string[] = [];
    try { bounces = await detectBounces(); } catch (e) { await logEvent('bounce_check_error', { error: String(e) }); }
    const r = await runTick();
    return { ...r, results: [...bounces, ...('results' in r && r.results ? r.results : [])] };
  } finally {
    await releaseTick();
  }
}
