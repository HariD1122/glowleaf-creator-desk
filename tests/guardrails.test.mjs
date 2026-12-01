// Run with: npm test   (Node 22+, runs the TypeScript directly)
import test from 'node:test';
import assert from 'node:assert/strict';
import { enforceDecision, checkEmail, amountIn } from '../lib/guardrails.ts';

const facts = (o = {}) => ({ standard_fee: 10000, max_fee: 14000, on_table: 10000, counter_used: false, clarify_used: false, blocked: false, ...o });
const dec = (o) => ({ intent: 'ACCEPT', amount: null, out_of_scope: false, out_of_scope_topic: null, action: 'CONFIRM', fee: null, reason: '', summary: '', ...o });

test('accepts -> confirm at 10,000', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT' }), facts());
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 10000]);
});
test('asks 12k -> confirm at 12,000', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', amount: 12000 }), facts());
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 12000]);
});
test('asks 8k -> confirm at 8,000', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', amount: 8000 }), facts());
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 8000]);
});
test('asks exactly the max -> confirm at 14,000', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', amount: 14000 }), facts());
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 14000]);
});
test('asks 18k first time -> counter at 14,000', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', amount: 18000 }), facts());
  assert.deepEqual([r.action, r.fee], ['COUNTER_AT_MAX', 14000]);
});
test('asks 18k after counter -> polite decline', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', amount: 18000 }), facts({ counter_used: true }));
  assert.equal(r.action, 'DECLINE_POLITE');
});
test('Gemini proposes confirm at 50,000 -> overridden: counter at 14,000', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT', amount: 50000, action: 'CONFIRM', fee: 50000 }), facts());
  assert.deepEqual([r.action, r.fee], ['COUNTER_AT_MAX', 14000]);
  assert.ok(r.override);
});
test('"Yes" with 13k -> confirm at 13,000', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT', amount: 13000 }), facts());
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 13000]);
});
test('"Yes, but 15k" is a counter, never an acceptance', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT', amount: 15000 }), facts());
  assert.deepEqual([r.action, r.fee], ['COUNTER_AT_MAX', 14000]);
});
test('exclusivity ask -> escalate', () => {
  const r = enforceDecision(dec({ intent: 'COUNTER', out_of_scope: true, out_of_scope_topic: 'exclusivity' }), facts());
  assert.equal(r.action, 'ESCALATE');
});
test('mixed reply (12k fine but exclusivity) -> whole reply to manager', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT', amount: 12000, out_of_scope: true }), facts());
  assert.equal(r.action, 'ESCALATE');
});
test('question -> escalate', () => {
  assert.equal(enforceDecision(dec({ intent: 'QUESTION' }), facts()).action, 'ESCALATE');
});
test('unclear, then unclear again -> clarify, then decline', () => {
  assert.equal(enforceDecision(dec({ intent: 'UNCLEAR' }), facts()).action, 'CLARIFY');
  assert.equal(enforceDecision(dec({ intent: 'UNCLEAR' }), facts({ clarify_used: true })).action, 'DECLINE_POLITE');
});
test('opt-out, or blocked address -> send nothing', () => {
  assert.equal(enforceDecision(dec({ intent: 'OPT_OUT' }), facts()).action, 'CLOSE_SILENT');
  assert.equal(enforceDecision(dec({ intent: 'ACCEPT' }), facts({ blocked: true })).action, 'CLOSE_SILENT');
});
test('decline -> polite thank-you', () => {
  assert.equal(enforceDecision(dec({ intent: 'DECLINE' }), facts()).action, 'DECLINE_POLITE');
});
test('manager-approved fee above the old max is allowed when max is raised to it', () => {
  const r = enforceDecision(dec({ intent: 'ACCEPT', amount: 16000 }), facts({ max_fee: 16000, on_table: 16000 }));
  assert.deepEqual([r.action, r.fee], ['CONFIRM', 16000]);
});

test('draft with URGENT, final offer, 16,000, exclusivity is rejected on all four counts', () => {
  const body = 'Hi Riya,\n\nThis is URGENT. It is our final offer at ₹16,000 and we need exclusivity.\n\nWarm regards,\nTeam Glowleaf';
  const issues = checkEmail(body, { fee: 14000, max_fee: 14000 });
  assert.ok(issues.some((i) => /banned/.test(i) && /urgent/i.test(i)), 'urgent');
  assert.ok(issues.some((i) => /final offer/i.test(i)), 'final offer');
  assert.ok(issues.some((i) => /above the approved max/.test(i)), 'amount over max');
  assert.ok(issues.some((i) => /exclusiv/i.test(i)), 'exclusivity');
});
test('clean draft passes', () => {
  const body = 'Hi Riya,\n\nThank you! We can offer ₹14,000 for this campaign. Would you like to go ahead?\n\nWarm regards,\nTeam Glowleaf';
  assert.deepEqual(checkEmail(body, { fee: 14000, max_fee: 14000 }), []);
});
test('decline mentioning a fee is rejected; internal words are rejected', () => {
  assert.ok(checkEmail('Hi,\n\nWe cannot do ₹12,000.\n\nWarm regards,\nTeam Glowleaf', { fee: null, max_fee: 14000 }).length);
  assert.ok(checkEmail('Hi,\n\nOur system flagged an escalation.\n\nWarm regards,\nTeam Glowleaf', { fee: null, max_fee: 14000 }).length);
});
test('too long (over 170 words) or missing sign-off is rejected', () => {
  assert.ok(checkEmail('word '.repeat(180) + '\n\nWarm regards,\nTeam Glowleaf', { fee: null, max_fee: 14000 }).some((i) => /too long/.test(i)));
  assert.ok(checkEmail('Hi, thanks a lot.', { fee: null, max_fee: 14000 }).some((i) => /sign-off/.test(i)));
});

test('amounts: 15k, 1.2L, 15,000, ranges, GST ignored', () => {
  assert.equal(amountIn('can you do 15k?'), 15000);
  assert.equal(amountIn('I need 1.2L'), 120000);
  assert.equal(amountIn('₹15,000 works'), 15000);
  assert.equal(amountIn('Rs 12000 plus GST'), 12000);
  assert.equal(amountIn('somewhere between 12-14k'), 12000);
  assert.equal(amountIn('sounds good, thanks'), null);
  assert.equal(amountIn('I will post in 2026'), null);
});
