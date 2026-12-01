# Glowleaf Creator Desk

Creator outreach for Glowleaf (Mesa T2 mid-term build). The brand manager uploads a roster, confirms, and the app emails every creator from her Gmail, negotiates within approved fees using Gemini plus hard guardrails, chases non-replies, and reports results.

**Stack:** Next.js on Vercel · Supabase (Postgres) · Gmail API · Gemini

## Pages
1. **Setup** – default timers, Excel upload or manual entry, roster checks, per-invite timers, confirm and send.
2. **Inbox** – creator replies, escalations "With manager" (shown in amber), the manager's emailed decision, her stored replies, optional manual reply with a fee-above-max hold.
3. **Funnel** – live stage counts, creators under each stage, full email trail.
4. **Results** – table of fees, terms and status; Excel and PDF export.
5. **Founder** – one-page report; 2:00 snapshot when timers run past two hours; PDF export.

## How a reply is handled
1. Every 10 minutes `/api/cron/tick` (Supabase pg_cron) reads new replies in each `[INV-xxx]` Gmail thread.
2. Gemini reads the reply and proposes an intent, amount and action (`lib/engine.ts`).
3. `lib/guardrails.ts` enforces the rules: fee never above max, one counter, one clarification, one reminder, opt-outs final, out-of-scope asks go to the manager.
4. Gemini drafts the email; the writing guardrails check tone, banned words, amounts and sign-off. Two failures fall back to a pre-written polite template.

## Rules (from the brief and the manager)
- Offer = standard fee. Any ask ≤ max is accepted at the creator's number.
- Ask > max → one counter at max; still more, or silence → polite decline.
- Unclear → ask once, then declined. No reply → one reminder, then NO_RESPONSE.
- Exclusivity / ad rights / payment terms / changed deliverables or dates / questions the roster cannot answer, a reply that mixes in-scope and out-of-scope asks, or Gemini failing → holding note to the creator and an email to the manager with ` – ESCALATION` in the subject (its own Gmail thread).
- The manager replies to that email in plain words. The next check reads her reply, stores it in the Inbox, and Gemini turns her decision into a polite email to the creator. A fee she approves is the only way a deal can sit above the creator's max. One reminder goes to her after 30 min; a creator who stays silent after her decision gets a closing note (Declined).
- A campaign stays open while any invite is waiting on the manager or the creator's answer.
- Timers are per invitation (default 45 min reminder, 90 min close, close-out +15 min).
- Concluded campaigns are deleted 14 days after closing (pg_cron).

## Component map
One-page map of who does what, which app does each step, and where the AI stops and fixed code decides: [PDF](docs/Glowleaf-Creator-Desk_Components-Map_Harikrishnan.pdf) · [editable HTML](docs/component-map.html) · [preview](docs/component-map-preview.png).

## Gemini model
`GEMINI_MODEL` is optional (default `gemini-2.5-flash`). If Google retires the configured model, `lib/gemini.ts` lists the available models and switches to the newest `gemini-<n>-flash`, so replies keep being read instead of all going to the manager.

## Tests
`npm test` runs the guardrail unit tests (the acceptance table: confirm at 10,000 / 12,000 / 8,000, counter at 14,000, decline after counter, override of a Gemini 50,000 confirm, escalation, opt-out, writing checks, amount parsing) and the roster checks.

## Setup
1. Supabase: tables are in `supabase/schema.sql`.
2. Vercel env vars: see `.env.example`.
3. Google Cloud: OAuth client (Web), redirect `https://<app>/api/gmail/callback`, Gmail API enabled, sending address added as a test user.
4. Open the app → **Connect Gmail**.
