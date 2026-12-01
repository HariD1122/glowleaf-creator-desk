import { db, logEvent } from './db';
import { sendToCreator } from './engine';
import { firstName, inr } from './format';
import type { Creator, Invitation } from './types';

/**
 * Standard outreach script: every creator gets the same opening email,
 * filled in only with their own details from the roster. No AI wording.
 */
export function standardOutreach(inv: Invitation, c: Creator, fee: number): string {
  return [
    `Hi ${firstName(c.name)},`,
    '',
    `Greetings from Glowleaf! We love the content you create and would be delighted to have you on our ${inv.campaign_title} campaign.`,
    '',
    'Here are the details:',
    `• Deliverables: ${inv.deliverables}`,
    `• Post by: ${inv.post_deadline}`,
    `• Fee: ${inr(fee)}`,
    '',
    'Could you reply to this email to let us know if you are happy to go ahead at this fee? If you have any questions, just reply here and we will get back to you.',
    '',
    'Thank you for your time, and we hope to work together.',
    '',
    'Warm regards,',
    'Team Glowleaf'
  ].join('\n');
}

export async function sendStandardOffer(inv: Invitation, c: Creator) {
  inv.on_table = c.standard_fee;
  await db().from('invitations').update({ on_table: c.standard_fee }).eq('id', inv.id);
  await sendToCreator(inv, c, 'offer', standardOutreach(inv, c, c.standard_fee));
  await db().from('invitations').update({ state: 'offer_sent', offer_sent_at: new Date().toISOString() }).eq('id', inv.id);
  await logEvent('offer_sent', { fee: c.standard_fee, script: 'standard' }, inv.id, inv.campaign_id);
}
