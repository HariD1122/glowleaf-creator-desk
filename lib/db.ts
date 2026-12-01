import { createClient, SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/** Server-only Supabase client. Uses the secret key, which never reaches the browser. */
export function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY).');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export async function logEvent(event: string, detail: Record<string, unknown> = {}, invitationId?: string, campaignId?: string) {
  await db().from('event_log').insert({ event, detail, invitation_id: invitationId ?? null, campaign_id: campaignId ?? null });
}
