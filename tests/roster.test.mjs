import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRows } from '../lib/roster.ts';

const row = (o = {}) => ({ invite_code: 'INV-001', creator_id: 'C001', name: 'Riya Kapoor', email: 'riya@example.com', niche: 'Skincare', standard_fee: 10000, max_fee: 14000, campaign_title: 'Glow', deliverables: '1 Reel', post_deadline: '2026-12-15', manager_email: 'm@example.com', ...o });

test('a clean roster has no errors', () => assert.deepEqual(validateRows([row()]), []));
test('every error is named, and sending needs zero errors', () => {
  const errs = validateRows([row({ email: 'nope', max_fee: 5000, manager_email: '' })]);
  assert.ok(errs.some((e) => /email/.test(e)));
  assert.ok(errs.some((e) => /max fee/.test(e)));
  assert.ok(errs.some((e) => /manager email/.test(e)));
});
test('duplicate invite IDs are rejected', () => {
  assert.ok(validateRows([row(), row({ creator_id: 'C002', email: 'b@example.com' })]).some((e) => /used twice/.test(e)));
});
test('one email on two creators is rejected, regardless of case', () => {
  const errs = validateRows([row(), row({ invite_code: 'INV-002', creator_id: 'C002', email: 'RIYA@example.com' })]);
  assert.ok(errs.some((e) => /already used/.test(e)));
});
test('creator not on the Creators sheet is rejected', () => {
  assert.ok(validateRows([row({ _known: false })]).some((e) => /not on the Creators sheet/.test(e)));
});
