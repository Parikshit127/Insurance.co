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

/** The six steps a coordinator follows a case through. */
export const CASE_STEPS = ['Request sent', 'With insurer', 'Pre-auth decision', 'Claim being built', 'Claim with insurer', 'Paid'] as const;

const STEP_OF: Record<CaseState, number> = {
  INTAKE_RECEIVED: 0, REGISTERED: 0, ELIGIBILITY_VERIFIED: 0,
  PREAUTH_SUBMITTED: 1, PREAUTH_QUERIED: 1,
  PREAUTH_APPROVED: 2, PREAUTH_REJECTED: 2, TREATMENT_ONGOING: 2, DISCHARGE_AUTH_PENDING: 2,
  DISCHARGED: 3,
  CLAIM_SUBMITTED: 4, CLAIM_QUERIED: 4, CLAIM_APPROVED: 4, CLAIM_DENIED: 4, APPEAL_PENDING: 4, APPEAL_DECIDED: 4,
  ACCEPTED_AS_DENIED: 4, PAYMENT_PENDING: 4, RECOVERY_PENDING: 4, WRITTEN_OFF: 4,
  PAID: 5, RECONCILED: 5, CLOSED: 5,
  CANCELLED: 0,
};

const STOPPED: CaseState[] = ['PREAUTH_REJECTED', 'CLAIM_DENIED', 'ACCEPTED_AS_DENIED', 'WRITTEN_OFF', 'CANCELLED'];

/**
 * Where a case stands on CASE_STEPS. A claim the hospital has asked us to
 * build counts as step 3 even while the state machine still shows the
 * pre-auth stage, because that is what is actually happening to it.
 */
export function caseStep(state: CaseState, claimRequested: boolean): { index: number; stopped: boolean; done: boolean } {
  const base = STEP_OF[state];
  const index = claimRequested && base < 3 ? 3 : base;
  return { index, stopped: STOPPED.includes(state), done: index === 5 };
}

export const STAGE_LABEL: Record<string, string> = {
  RECEIVED: 'Received by us',
  PREAUTH_IN_PROGRESS: 'Pre-auth in progress',
  PREAUTH_APPROVED: 'Pre-auth approved',
  PREAUTH_REJECTED: 'Pre-auth rejected',
  CLAIM_IN_PROGRESS: 'Claim in progress',
  SETTLED: 'Settled',
  CLOSED_UNPAID: 'Closed unpaid',
};

export interface TimelineEvent {
  id: string;
  sequence: number;
  type: string;
  occurredAt: string;
  fromState: string | null;
  toState: string | null;
  reason: string | null;
}

/**
 * The case timeline as a coordinator should read it. Our internal bookkeeping
 * steps are dropped, and a state change is described by what it means to the
 * hospital, not by the name of the state.
 */
export function describeEvent(e: TimelineEvent): { title: string; detail?: string; tone: 'neutral' | 'good' | 'bad' | 'attention' } | null {
  switch (e.type) {
    case 'INTAKE_RECEIVED':
      return { title: 'Request sent to the claims team', tone: 'neutral' };
    case 'CASE_REGISTERED':
    case 'ELIGIBILITY_VERIFIED':
      return null; // our own review steps — nothing for the hospital to act on or wait for
    case 'DOCUMENT_UPLOADED':
      return { title: 'Document uploaded', tone: 'neutral' };
    case 'PREAUTH_SUBMITTED':
      return e.fromState === 'PREAUTH_QUERIED'
        ? { title: 'Query answered — back with the insurer', tone: 'neutral' }
        : { title: 'Pre-auth sent to the insurer', tone: 'neutral' };
    case 'QUERY_RECEIVED':
      return { title: 'A query was raised', detail: e.reason ?? undefined, tone: 'attention' };
    case 'QUERY_ANSWERED':
      return { title: 'Query answered by the hospital', tone: 'neutral' };
    case 'QUERY_CLOSED':
      return { title: 'Query closed', tone: 'neutral' };
    case 'PREAUTH_RESPONDED':
      return e.toState === 'PREAUTH_REJECTED'
        ? { title: 'Insurer rejected the pre-auth', detail: e.reason ?? undefined, tone: 'bad' }
        : { title: 'Insurer approved the pre-auth', detail: e.reason ?? undefined, tone: 'good' };
    case 'CLAIM_REQUESTED':
      return { title: 'Discharge papers sent — claim requested', detail: e.reason ?? undefined, tone: 'neutral' };
    case 'FINAL_AUTHORISED':
      return { title: 'Patient discharged — claim being prepared', tone: 'neutral' };
    case 'CLAIM_SUBMITTED':
      return e.fromState === 'CLAIM_QUERIED'
        ? { title: 'Query answered — claim back with the insurer', tone: 'neutral' }
        : { title: 'Claim sent to the insurer', tone: 'neutral' };
    case 'CLAIM_RESPONDED':
      return { title: 'Insurer approved the claim', detail: e.reason ?? undefined, tone: 'good' };
    case 'DENIAL_RECORDED':
      return { title: 'Insurer denied the claim', detail: e.reason ?? undefined, tone: 'bad' };
    case 'PAYMENT_RECEIVED':
      return { title: 'Payment received', tone: 'good' };
    case 'CASE_CANCELLED':
      return { title: 'Request cancelled', detail: e.reason ?? undefined, tone: 'bad' };
    default:
      return { title: e.type.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), tone: 'neutral' };
  }
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });

/** A date-only value (YYYY-MM-DD) shown without any time-zone shift. */
export const formatDateOnly = (d: string | null) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export function ageFrom(dateOfBirth: string | null): string | null {
  if (!dateOfBirth) return null;
  const [y, m, d] = dateOfBirth.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age >= 0 ? `${age} yrs` : null;
}
