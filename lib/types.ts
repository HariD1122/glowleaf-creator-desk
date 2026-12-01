export type FinalStatus = 'CONFIRMED' | 'DECLINED' | 'NO_RESPONSE' | 'ESCALATED';
export type InviteState = 'draft' | 'offer_sent' | 'reminded' | 'countered' | 'clarify_sent' | 'needs_manager' | 'post_manager' | 'final';

export interface RosterRow {
  invite_code: string;
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
  campaign_title: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  reminder_min?: number;
  close_min?: number;
}

export interface Invitation {
  id: string;
  campaign_id: string;
  invite_code: string;
  creator_id: string;
  campaign_title: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
  reminder_min: number;
  close_min: number;
  state: InviteState;
  on_table: number | null;
  counter_used: boolean;
  clarify_used: boolean;
  reminder_used: boolean;
  has_replied: boolean;
  final_status: FinalStatus | null;
  final_fee: number | null;
  terms_asked: string | null;
  note: string | null;
  ai_summary: string | null;
  gmail_thread_id: string | null;
  offer_sent_at: string | null;
  reminder_sent_at: string | null;
  last_outbound_at: string | null;
  closed_at: string | null;
  bounced?: boolean;
  escalation_thread_id?: string | null;
  escalated_at?: string | null;
  manager_reminded?: boolean;
  manager_followup_used?: boolean;
  manager_decision?: string | null;
  manager_forwarded_at?: string | null;
  last_gmail_message_id?: string | null;
}

export interface Creator {
  campaign_id: string;
  creator_id: string;
  name: string;
  email: string;
  niche: string | null;
  standard_fee: number;
  max_fee: number;
}

export type Intent = 'ACCEPT' | 'COUNTER' | 'DECLINE' | 'OPT_OUT' | 'UNCLEAR' | 'QUESTION';
export type Action = 'CONFIRM' | 'COUNTER_AT_MAX' | 'DECLINE_POLITE' | 'CLARIFY' | 'ESCALATE' | 'CLOSE_SILENT';

export interface Decision {
  intent: Intent;
  amount: number | null;
  out_of_scope: boolean;
  out_of_scope_topic: string | null;
  action: Action;
  fee: number | null;
  reason: string;
  summary: string;
}
