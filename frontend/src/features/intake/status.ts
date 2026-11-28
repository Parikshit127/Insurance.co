import type { CaseState } from '@insurance-os/contracts';

type Tone = 'secondary' | 'default' | 'warning' | 'success' | 'destructive' | 'outline';

/**
 * What a hospital coordinator is told about a request. Derived from case state
 * and nothing else — there is no separately maintained "hospital status".
 */
export const HOSPITAL_STATUS: Record<CaseState, { label: string; tone: Tone }> = {
  INTAKE_RECEIVED:        { label: 'Received', tone: 'secondary' },
  REGISTERED:             { label: 'Being prepared', tone: 'default' },
  ELIGIBILITY_VERIFIED:   { label: 'Being prepared', tone: 'default' },
  PREAUTH_SUBMITTED:      { label: 'Sent to insurer', tone: 'warning' },
  PREAUTH_QUERIED:        { label: 'Insurer has a question', tone: 'warning' },
  PREAUTH_APPROVED:       { label: 'Pre-auth approved', tone: 'success' },
  PREAUTH_REJECTED:       { label: 'Pre-auth not approved', tone: 'destructive' },
  TREATMENT_ONGOING:      { label: 'Pre-auth approved', tone: 'success' },
  DISCHARGE_AUTH_PENDING: { label: 'Discharge approval awaited', tone: 'warning' },
  DISCHARGED:             { label: 'Claim being prepared', tone: 'default' },
  CLAIM_SUBMITTED:        { label: 'Claim sent to insurer', tone: 'warning' },
  CLAIM_QUERIED:          { label: 'Insurer has a question', tone: 'warning' },
  CLAIM_APPROVED:         { label: 'Claim approved', tone: 'success' },
  CLAIM_DENIED:           { label: 'Claim denied — being followed up', tone: 'destructive' },
  APPEAL_PENDING:         { label: 'Appeal filed', tone: 'warning' },
  APPEAL_DECIDED:         { label: 'Appeal decided', tone: 'default' },
  ACCEPTED_AS_DENIED:     { label: 'Claim denied', tone: 'destructive' },
  PAYMENT_PENDING:        { label: 'Payment awaited', tone: 'warning' },
  PAID:                   { label: 'Paid', tone: 'success' },
  RECOVERY_PENDING:       { label: 'Short payment — being followed up', tone: 'warning' },
  RECONCILED:             { label: 'Paid', tone: 'success' },
  WRITTEN_OFF:            { label: 'Closed — not recovered', tone: 'outline' },
  CLOSED:                 { label: 'Closed', tone: 'outline' },
  CANCELLED:              { label: 'Cancelled', tone: 'outline' },
};

const EVENT_LABEL: Record<string, string> = {
  INTAKE_RECEIVED: 'Request received',
  DOCUMENT_UPLOADED: 'Document uploaded',
  CASE_REGISTERED: 'Documents reviewed',
  ELIGIBILITY_VERIFIED: 'Cover confirmed',
  PREAUTH_SUBMITTED: 'Pre-auth sent to insurer',
  PREAUTH_RESPONDED: 'Insurer responded',
  QUERY_RECEIVED: 'Insurer asked a question',
  CLAIM_SUBMITTED: 'Claim sent to insurer',
  CLAIM_RESPONDED: 'Insurer responded to the claim',
  PAYMENT_RECEIVED: 'Payment received',
  CASE_CANCELLED: 'Request cancelled',
};

export function eventLabel(type: string): string {
  return EVENT_LABEL[type] ?? type.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
}
