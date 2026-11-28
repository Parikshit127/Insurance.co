import type { CaseState, CaseSummary } from '@insurance-os/contracts';
import { formatINR } from '@/lib/money';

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
  DISCHARGE_AUTH_PENDING: { label: 'Final approval awaited', tone: 'warning' },
  DISCHARGED:             { label: 'Discharged — claim being prepared', tone: 'default' },
  CLAIM_SUBMITTED:        { label: 'Claim sent to insurer', tone: 'warning' },
  CLAIM_QUERIED:          { label: 'Insurer has a question', tone: 'warning' },
  CLAIM_APPROVED:         { label: 'Claim approved — payment awaited', tone: 'success' },
  CLAIM_DENIED:           { label: 'Claim denied — being followed up', tone: 'destructive' },
  APPEAL_PENDING:         { label: 'Appeal filed', tone: 'warning' },
  APPEAL_DECIDED:         { label: 'Appeal decided', tone: 'default' },
  ACCEPTED_AS_DENIED:     { label: 'Claim denied', tone: 'destructive' },
  PAYMENT_PENDING:        { label: 'Claim approved — payment awaited', tone: 'success' },
  PAID:                   { label: 'Paid', tone: 'success' },
  RECOVERY_PENDING:       { label: 'Short payment — being followed up', tone: 'warning' },
  RECONCILED:             { label: 'Paid', tone: 'success' },
  WRITTEN_OFF:            { label: 'Closed — not recovered', tone: 'outline' },
  CLOSED:                 { label: 'Closed', tone: 'outline' },
  CANCELLED:              { label: 'Cancelled', tone: 'outline' },
};

/** The steps a coordinator follows a cashless case through, from request to money in the bank. */
export const CASE_STEPS = ['Request sent', 'With insurer', 'Pre-auth decision', 'Final approval', 'Claim settlement', 'Paid'] as const;
/** A claim raised without a pre-auth has no approval stages to show. */
export const DIRECT_CLAIM_STEPS = ['Papers sent', 'Claim being prepared', 'Claim with insurer', 'Paid'] as const;

const STEP_OF: Record<CaseState, number> = {
  INTAKE_RECEIVED: 0, REGISTERED: 0, ELIGIBILITY_VERIFIED: 0,
  PREAUTH_SUBMITTED: 1, PREAUTH_QUERIED: 1,
  PREAUTH_APPROVED: 2, PREAUTH_REJECTED: 2, TREATMENT_ONGOING: 2,
  DISCHARGE_AUTH_PENDING: 3,
  DISCHARGED: 4, CLAIM_SUBMITTED: 4, CLAIM_QUERIED: 4, CLAIM_APPROVED: 4, CLAIM_DENIED: 4, APPEAL_PENDING: 4,
  APPEAL_DECIDED: 4, ACCEPTED_AS_DENIED: 4, PAYMENT_PENDING: 4, RECOVERY_PENDING: 4, WRITTEN_OFF: 4,
  PAID: 5, RECONCILED: 5, CLOSED: 5,
  CANCELLED: 0,
};

const DIRECT_STEP_OF: Partial<Record<CaseState, number>> = {
  INTAKE_RECEIVED: 0, DISCHARGED: 1, PAID: 3, RECONCILED: 3, CLOSED: 3,
};

const STOPPED: CaseState[] = ['PREAUTH_REJECTED', 'CLAIM_DENIED', 'ACCEPTED_AS_DENIED', 'WRITTEN_OFF', 'CANCELLED'];

type StepCase = Pick<CaseSummary, 'state' | 'intakeKind'>;

export function caseSteps(c: StepCase): { steps: readonly string[]; index: number; stopped: boolean; done: boolean } {
  if (c.intakeKind === 'CLAIM') {
    const index = DIRECT_STEP_OF[c.state] ?? 2;
    return { steps: DIRECT_CLAIM_STEPS, index, stopped: STOPPED.includes(c.state), done: index === 3 };
  }
  const index = STEP_OF[c.state];
  // A rejected pre-auth that went on to a claim is no longer stopped at the pre-auth step.
  return { steps: CASE_STEPS, index, stopped: STOPPED.includes(c.state), done: index === 5 };
}

/** Coarse phase, for filtering lists. */
export function casePhase(c: StepCase): 'PREAUTH' | 'CLAIM' | 'PAID' {
  const { index, done } = caseSteps(c);
  if (done) return 'PAID';
  if (c.intakeKind === 'CLAIM') return 'CLAIM';
  return index <= 2 ? 'PREAUTH' : 'CLAIM';
}

export interface NextStep {
  tone: 'action' | 'waiting' | 'good' | 'bad';
  title: string;
  body: string;
  action?: { label: string; href: string };
}

const CAN_SEND_PAPERS: CaseState[] = ['PREAUTH_APPROVED', 'TREATMENT_ONGOING', 'PREAUTH_REJECTED'];

export const canSendDischargePapers = (c: Pick<CaseSummary, 'state' | 'intakeKind' | 'claimRequestedAt'>) =>
  !c.claimRequestedAt && (CAN_SEND_PAPERS.includes(c.state) || (c.state === 'INTAKE_RECEIVED' && c.intakeKind === 'CLAIM'));

/**
 * The one thing the desk should know about a case right now: what to do, or
 * that there is nothing to do and who has it. Every case answers this.
 */
export function nextStep(c: CaseSummary): NextStep {
  const papers = { label: 'Send discharge papers', href: `/hospital/cases/${c.id}/discharge` };

  if (c.openQueryCount > 0) {
    return {
      tone: 'action',
      title: `${c.openQueryCount} quer${c.openQueryCount === 1 ? 'y needs' : 'ies need'} your answer`,
      body: 'The case cannot move until it is answered.',
      action: { label: 'Answer now', href: `/hospital/cases/${c.id}#queries` },
    };
  }

  switch (c.state) {
    case 'INTAKE_RECEIVED':
      return c.intakeKind === 'CLAIM' && !c.claimRequestedAt
        ? { tone: 'action', title: 'Upload the discharge summary and final bill', body: 'We start on the claim as soon as they arrive.', action: papers }
        : { tone: 'waiting', title: 'With our claims team', body: 'We are checking the request before it goes to the insurer. Nothing is needed from you.' };
    case 'REGISTERED':
    case 'ELIGIBILITY_VERIFIED':
      return { tone: 'waiting', title: 'With our claims team', body: 'We are checking the request before it goes to the insurer. Nothing is needed from you.' };
    case 'PREAUTH_SUBMITTED':
    case 'PREAUTH_QUERIED':
      return { tone: 'waiting', title: 'With the insurer', body: 'Insurers are required to decide a cashless request within one hour. Nothing is needed from you.' };
    case 'PREAUTH_APPROVED':
    case 'TREATMENT_ONGOING':
      return {
        tone: 'action',
        title: `Pre-auth approved for ${formatINR(c.approvedAmount)}`,
        body: 'When the patient is ready to leave, send the discharge summary and final bill. We get the insurer’s final approval from them.',
        action: papers,
      };
    case 'PREAUTH_REJECTED':
      return c.claimRequestedAt
        ? { tone: 'waiting', title: 'Claim being prepared', body: 'We have the discharge papers.' }
        : {
            tone: 'bad',
            title: 'The insurer rejected the pre-auth',
            body: 'The patient will need to pay the bill. After discharge you can still send the papers, and we will file a reimbursement claim.',
            action: papers,
          };
    case 'DISCHARGE_AUTH_PENDING':
      return { tone: 'waiting', title: 'Final approval awaited', body: 'Ask the patient to wait. Insurers are required to give the final approval within three hours of receiving the bill.' };
    case 'DISCHARGED':
      return c.patientLiability !== null
        ? {
            tone: 'good',
            title: 'The patient can be discharged',
            body: `The insurer will pay ${formatINR(c.approvedAmount)}. Collect ${formatINR(c.patientLiability)} from the patient. We are now preparing the claim.`,
          }
        : { tone: 'waiting', title: 'Claim being prepared', body: 'We have the discharge papers and are preparing the claim. Nothing is needed from you.' };
    case 'CLAIM_SUBMITTED':
    case 'CLAIM_QUERIED':
      return { tone: 'waiting', title: 'Claim with the insurer', body: 'We are following it up. Nothing is needed from you.' };
    case 'CLAIM_APPROVED':
    case 'PAYMENT_PENDING':
      return { tone: 'good', title: `Claim approved for ${formatINR(c.approvedAmount)}`, body: 'Payment from the insurer is awaited.' };
    case 'CLAIM_DENIED':
    case 'APPEAL_PENDING':
    case 'APPEAL_DECIDED':
      return { tone: 'bad', title: 'The insurer denied the claim', body: 'We are reviewing the reason and whether to appeal.' };
    case 'PAID':
    case 'RECONCILED':
    case 'CLOSED':
    case 'RECOVERY_PENDING':
      return { tone: 'good', title: `Paid ${formatINR(c.settledAmount)}`, body: 'The insurer’s payment has been received.' };
    default:
      return { tone: 'bad', title: 'Closed', body: 'No payment was received on this case.' };
  }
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
    case 'DISCHARGE_PAPERS_RECEIVED':
      return { title: 'Discharge papers sent to the claims team', detail: e.reason ?? undefined, tone: 'neutral' };
    case 'TREATMENT_STARTED':
    case 'PAYMENT_PENDING':
      return null; // bookkeeping steps between two events that are already shown
    case 'DISCHARGE_REQUESTED':
      return { title: 'Final approval requested from the insurer', tone: 'neutral' };
    case 'FINAL_AUTHORISED':
      return e.fromState === 'DISCHARGE_AUTH_PENDING'
        ? { title: 'Insurer gave its final approval', detail: e.reason ?? undefined, tone: 'good' }
        : null;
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
