-- Glowleaf Creator Desk schema (applied to Supabase project "glow leaf").
-- All tables have RLS on and no policies: only the server (secret key) can read or write.
create extension if not exists pgcrypto;
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.campaigns (id uuid primary key default gen_random_uuid(), name text not null, default_reminder_min int not null default 45, default_close_min int not null default 90, status text not null default 'draft' check (status in ('draft','active','closed')), created_at timestamptz not null default now(), sent_at timestamptz, closed_at timestamptz);
create table public.creators (campaign_id uuid not null references public.campaigns(id) on delete cascade, creator_id text not null, name text not null, email text not null, niche text, standard_fee int not null check (standard_fee > 0), max_fee int not null check (max_fee > 0), primary key (campaign_id, creator_id), check (max_fee >= standard_fee));
create table public.invitations (id uuid primary key default gen_random_uuid(), campaign_id uuid not null references public.campaigns(id) on delete cascade, invite_code text not null, creator_id text not null, campaign_title text not null, deliverables text not null, post_deadline text not null, manager_email text not null, reminder_min int not null, close_min int not null, state text not null default 'draft' check (state in ('draft','offer_sent','reminded','countered','clarify_sent','needs_manager','post_manager','final')), on_table int, counter_used boolean not null default false, clarify_used boolean not null default false, reminder_used boolean not null default false, has_replied boolean not null default false, final_status text check (final_status in ('CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')), final_fee int, terms_asked text, note text, ai_summary text, gmail_thread_id text, last_gmail_message_id text, offer_sent_at timestamptz, reminder_sent_at timestamptz, last_outbound_at timestamptz, closed_at timestamptz, bounced boolean not null default false, escalation_thread_id text, escalated_at timestamptz, manager_reminded boolean not null default false, manager_followup_used boolean not null default false, manager_decision text, manager_forwarded_at timestamptz, created_at timestamptz not null default now(), unique (campaign_id, invite_code), foreign key (campaign_id, creator_id) references public.creators(campaign_id, creator_id) on delete cascade);
create table public.messages (id uuid primary key default gen_random_uuid(), invitation_id uuid not null references public.invitations(id) on delete cascade, direction text not null check (direction in ('in','out')), kind text not null, subject text, body text not null, gmail_message_id text unique, rfc_message_id text, ai_intent text, ai_reason text, at timestamptz not null default now());
create table public.held_emails (id uuid primary key default gen_random_uuid(), invitation_id uuid not null references public.invitations(id) on delete cascade, body text not null, fee int, reason text not null, status text not null default 'pending' check (status in ('pending','sent','dropped')), created_at timestamptz not null default now());
create table public.blocked_emails (email text primary key, reason text not null, created_at timestamptz not null default now());
create table public.event_log (id bigserial primary key, invitation_id uuid references public.invitations(id) on delete cascade, campaign_id uuid references public.campaigns(id) on delete cascade, event text not null, detail jsonb, at timestamptz not null default now());
create table public.founder_snapshots (campaign_id uuid primary key references public.campaigns(id) on delete cascade, taken_at timestamptz not null default now(), data jsonb not null);
create table public.gmail_account (id int primary key default 1 check (id = 1), email text not null, refresh_token_enc text not null, history_id text, updated_at timestamptz not null default now());
create table public.app_meta (key text primary key, value text, updated_at timestamptz not null default now());
-- enable RLS on every table (no policies)
do $$ declare t text; begin for t in select tablename from pg_tables where schemaname='public' loop execute format('alter table public.%I enable row level security', t); end loop; end $$;

-- Daily: delete campaigns concluded more than 14 days ago
select cron.schedule('glowleaf-clear-concluded', '30 20 * * *', $$delete from public.campaigns where status = 'closed' and closed_at < now() - interval '14 days'$$);
-- Every 10 minutes: call the app's reply check (set the URL and CRON_SECRET)
-- select cron.schedule('glowleaf-tick', '*/10 * * * *', $$select net.http_post(url := 'https://<app>/api/cron/tick', headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'))$$);


create index if not exists invitations_state_idx on public.invitations (state);
create index if not exists invitations_gmail_thread_id_idx on public.invitations (gmail_thread_id);
create index if not exists messages_invitation_id_at_idx on public.messages (invitation_id, at);
