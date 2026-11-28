import { CaseState, CaseContext } from './case.types';
import { InvalidTransitionError } from './errors';

type Guard = (c: CaseContext) => true | string;

const requireReconciled: Guard = (c) =>
  c.isReconciled || 'case cannot close before it is reconciled';

const requireHumanWriteOff: Guard = (c) =>
  (c.hasWriteOffApproval && !!c.actorHasPermission?.('case:write_off')) ||
  'write-off requires an explicit approval by an authorised user';

const TRANSITIONS: Record<CaseState, { to: CaseState; guards?: Guard[] }[]> = {
  // A hospital upload opens the case here; our review of the uploaded
  // documents moves it on. A claim uploaded with no pre-auth on record (a
  // reimbursement, or a case the hospital ran itself before onboarding)
  // enters the lifecycle at DISCHARGED.
  INTAKE_RECEIVED: [
    { to: 'REGISTERED' },
    { to: 'DISCHARGED' },
    { to: 'CANCELLED' },
  ],
  REGISTERED: [
    { to: 'ELIGIBILITY_VERIFIED' },
    { to: 'CANCELLED' },
  ],
  ELIGIBILITY_VERIFIED: [
    { to: 'PREAUTH_SUBMITTED' },
    { to: 'DISCHARGED' }, // reimbursement path — no pre-auth
    { to: 'CANCELLED' },
  ],
  PREAUTH_SUBMITTED: [
    { to: 'PREAUTH_QUERIED' },
    { to: 'PREAUTH_APPROVED' },
    { to: 'PREAUTH_REJECTED' },
  ],
  PREAUTH_QUERIED: [
    { to: 'PREAUTH_SUBMITTED' },
    { to: 'PREAUTH_REJECTED' },
  ],
  PREAUTH_APPROVED: [
    { to: 'TREATMENT_ONGOING' },
  ],
  PREAUTH_REJECTED: [
    { to: 'DISCHARGED' },
    { to: 'CANCELLED' },
  ],
  TREATMENT_ONGOING: [
    { to: 'DISCHARGE_AUTH_PENDING' },
  ],
  DISCHARGE_AUTH_PENDING: [
    { to: 'DISCHARGED' },
  ],
  DISCHARGED: [
    { to: 'CLAIM_SUBMITTED' },
  ],
  CLAIM_SUBMITTED: [
    { to: 'CLAIM_QUERIED' },
    { to: 'CLAIM_APPROVED' },
    { to: 'CLAIM_DENIED' },
  ],
  CLAIM_QUERIED: [
    { to: 'CLAIM_SUBMITTED' },
    { to: 'CLAIM_APPROVED' },
    { to: 'CLAIM_DENIED' },
  ],
  CLAIM_APPROVED: [
    { to: 'PAYMENT_PENDING' },
  ],
  CLAIM_DENIED: [
    { to: 'APPEAL_PENDING' },
    { to: 'ACCEPTED_AS_DENIED' },
  ],
  APPEAL_PENDING: [
    { to: 'APPEAL_DECIDED' },
  ],
  APPEAL_DECIDED: [
    { to: 'PAYMENT_PENDING' },
    { to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] },
  ],
  ACCEPTED_AS_DENIED: [
    { to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] },
  ],
  PAYMENT_PENDING: [
    { to: 'PAID' },
  ],
  PAID: [
    { to: 'RECONCILED' },
    { to: 'RECOVERY_PENDING' },
  ],
  RECOVERY_PENDING: [
    { to: 'RECONCILED' },
    { to: 'WRITTEN_OFF', guards: [requireHumanWriteOff] },
  ],
  RECONCILED: [
    { to: 'CLOSED', guards: [requireReconciled] },
  ],
  WRITTEN_OFF: [],
  CLOSED: [],
  CANCELLED: [],
};

export function assertTransition(from: CaseState, to: CaseState, ctx: CaseContext = {}): void {
  const edge = TRANSITIONS[from]?.find((e) => e.to === to);
  if (!edge) throw new InvalidTransitionError(from, to);

  for (const guard of edge.guards ?? []) {
    const result = guard(ctx);
    if (result !== true) throw new InvalidTransitionError(from, to, result);
  }
}

export const isTerminal = (s: CaseState) => (TRANSITIONS[s]?.length ?? 0) === 0;
