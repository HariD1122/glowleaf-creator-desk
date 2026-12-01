import type { Action, Decision, Intent } from './types';

export interface Facts {
  standard_fee: number;
  max_fee: number;
  on_table: number;
  counter_used: boolean;
  clarify_used: boolean;
  blocked: boolean;
}

/**
 * Decision guardrails (D1–D12). Gemini proposes; this function enforces the hard limits.
 * Returns the action that is allowed, the fee for it and a note when Gemini was overruled.
 */
export function enforceDecision(d: Decision, f: Facts): { action: Action; fee: number | null; override: string | null } {
  const amt = d.amount != null && d.amount > 0 ? Math.round(d.amount) : null;
  const ov = (action: Action, fee: number | null, why: string) => ({ action, fee, override: action === d.action && fee === d.fee ? null : why });

  if (f.blocked) return ov('CLOSE_SILENT', null, 'Creator opted out earlier (D7)');
  if (d.intent === 'OPT_OUT') return ov('CLOSE_SILENT', null, 'Opt-out: no further email (D7)');
  if (d.out_of_scope || d.intent === 'QUESTION') return ov('ESCALATE', null, 'Out-of-scope ask or question goes to the manager (D8, D9)');
  if (d.intent === 'DECLINE') return ov('DECLINE_POLITE', null, 'Creator declined');

  if (d.intent === 'ACCEPT') {
    if (amt && amt !== f.on_table) {
      // "Yes, at 15k" is really a counter
      return enforceDecision({ ...d, intent: 'COUNTER' as Intent }, f);
    }
    return ov('CONFIRM', f.on_table, 'Clear yes to the fee on the table (D4)');
  }

  if (d.intent === 'COUNTER') {
    if (!amt) return clarifyOrClose(f, ov);
    if (amt <= f.max_fee) return ov('CONFIRM', amt, 'Ask within the approved max: agree at their number (D2)');
    if (!f.counter_used) return ov('COUNTER_AT_MAX', f.max_fee, 'Over max: one counter at the max (D3)');
    return ov('DECLINE_POLITE', null, 'Still over max after the counter (D3)');
  }

  return clarifyOrClose(f, ov);
}

function clarifyOrClose(f: Facts, ov: (a: Action, fee: number | null, why: string) => { action: Action; fee: number | null; override: string | null }) {
  if (!f.clarify_used) return ov('CLARIFY', f.on_table, 'Unclear: ask once (D5)');
  return ov('DECLINE_POLITE', null, 'Still unclear after clarification (D5)');
}

const BANNED = [/\burgent\b/i, /last chance/i, /final offer/i, /limited time/i, /max(imum)? budget/i, /approved (limit|max)/i, /\bescalat/i, /\bsystem\b/i, /\bA\.?I\.?\b/, /\bbot\b/i, /\bautomated\b/i];
const PROMISES = [/exclusiv/i, /usage rights?/i, /paid ads?/i, /whitelist/i, /boost(ing|ed)? (your|the) (post|reel|content)/i, /advance payment/i];

/** Writing guardrails (W1–W10). Returns a list of problems; empty means the draft may be sent. */
export function checkEmail(body: string, opts: { fee: number | null; max_fee: number; allowTopic?: boolean }): string[] {
  const issues: string[] = [];
  const words = body.trim().split(/\s+/).length;
  if (words > 170) issues.push(`too long (${words} words)`);
  if (!/Team Glowleaf\s*$/i.test(body.trim())) issues.push('missing "Team Glowleaf" sign-off');
  for (const r of BANNED) if (r.test(body)) issues.push(`banned wording: ${r}`);
  if (!opts.allowTopic) for (const r of PROMISES) if (r.test(body)) issues.push(`mentions a term outside the brief: ${r}`);
  for (const n of moneyIn(body)) {
    if (n > opts.max_fee) issues.push(`amount ₹${n} is above the approved max`);
    else if (opts.fee != null && n !== opts.fee) issues.push(`amount ₹${n} does not match the decided fee ₹${opts.fee}`);
    else if (opts.fee == null) issues.push(`mentions ₹${n} where no fee should be stated`);
  }
  return issues;
}

/** Money-like numbers: ₹/Rs/INR prefixed, "15k", or 4+ digit figures. */
export function moneyIn(text: string): number[] {
  const out: number[] = [];
  const re = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)\s*(k|l|lakh)?|\b(\d+(?:\.\d+)?)\s*(k|l|lakh)\b|\b(\d{1,3}(?:,\d{2,3})+|\d{4,7})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const raw = (m[1] || m[3] || m[5] || '').replace(/,/g, '');
    const unit = (m[2] || m[4] || '').toLowerCase();
    let v = parseFloat(raw);
    if (!isFinite(v)) continue;
    if (unit === 'k') v *= 1000; else if (unit === 'l' || unit === 'lakh') v *= 100000;
    if (!m[1] && !unit && (v >= 1900 && v <= 2100)) continue; // years
    if (v >= 500) out.push(Math.round(v));
  }
  return out;
}

/** The fee a creator names in free text: "15k", "1.2L", "₹15,000", "Rs 12000"; a range such as "12-14k" means its lower number. */
export function amountIn(text: string): number | null {
  const re = /(?:₹|rs\.?|inr)?\s*(\d+(?:,\d{2,3})*(?:\.\d+)?)\s*(k|l|lakhs?)?(?:\s*(?:-|–|to)\s*(\d+(?:,\d{2,3})*(?:\.\d+)?)\s*(k|l|lakhs?)?)?/gi;
  const found: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const unit = (m[2] || m[4] || '').toLowerCase();
    const scale = (u: string) => (u.startsWith('k') ? 1000 : u.startsWith('l') ? 100000 : 1);
    const a = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? scale(m[2].toLowerCase()) : unit ? scale(unit) : 1);
    const hadMark = /₹|rs|inr/i.test(m[0]) || !!unit;
    if (!isFinite(a) || (!hadMark && (a < 1000 || (a >= 1900 && a <= 2100)))) continue;
    if (a >= 500) found.push(Math.round(a));
  }
  return found.length ? found[0] : null;
}
