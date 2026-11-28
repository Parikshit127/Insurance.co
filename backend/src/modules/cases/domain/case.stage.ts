import { CaseState } from './case.types';

/**
 * The seven coarse stages a portfolio is reported in. Twenty-four states are
 * right for driving the workflow and useless on a dashboard.
 */
export type CaseStage =
  | 'RECEIVED'
  | 'PREAUTH_IN_PROGRESS'
  | 'PREAUTH_APPROVED'
  | 'PREAUTH_REJECTED'
  | 'CLAIM_IN_PROGRESS'
  | 'SETTLED'
  | 'CLOSED_UNPAID';

export const CASE_STAGES: CaseStage[] = [
  'RECEIVED', 'PREAUTH_IN_PROGRESS', 'PREAUTH_APPROVED', 'PREAUTH_REJECTED', 'CLAIM_IN_PROGRESS', 'SETTLED', 'CLOSED_UNPAID',
];

const STAGE_OF: Record<CaseState, CaseStage> = {
  INTAKE_RECEIVED: 'RECEIVED',
  REGISTERED: 'PREAUTH_IN_PROGRESS',
  ELIGIBILITY_VERIFIED: 'PREAUTH_IN_PROGRESS',
  PREAUTH_SUBMITTED: 'PREAUTH_IN_PROGRESS',
  PREAUTH_QUERIED: 'PREAUTH_IN_PROGRESS',
  PREAUTH_APPROVED: 'PREAUTH_APPROVED',
  TREATMENT_ONGOING: 'PREAUTH_APPROVED',
  DISCHARGE_AUTH_PENDING: 'PREAUTH_APPROVED',
  PREAUTH_REJECTED: 'PREAUTH_REJECTED',
  DISCHARGED: 'CLAIM_IN_PROGRESS',
  CLAIM_SUBMITTED: 'CLAIM_IN_PROGRESS',
  CLAIM_QUERIED: 'CLAIM_IN_PROGRESS',
  CLAIM_APPROVED: 'CLAIM_IN_PROGRESS',
  CLAIM_DENIED: 'CLAIM_IN_PROGRESS',
  APPEAL_PENDING: 'CLAIM_IN_PROGRESS',
  APPEAL_DECIDED: 'CLAIM_IN_PROGRESS',
  PAYMENT_PENDING: 'CLAIM_IN_PROGRESS',
  RECOVERY_PENDING: 'CLAIM_IN_PROGRESS',
  PAID: 'SETTLED',
  RECONCILED: 'SETTLED',
  CLOSED: 'SETTLED',
  ACCEPTED_AS_DENIED: 'CLOSED_UNPAID',
  WRITTEN_OFF: 'CLOSED_UNPAID',
  CANCELLED: 'CLOSED_UNPAID',
};

export const stageOf = (state: CaseState): CaseStage => STAGE_OF[state];

/** States from which the hospital may tell us the patient is discharged and ask for the claim. */
export const CLAIM_REQUESTABLE_STATES: CaseState[] = [
  'INTAKE_RECEIVED', 'PREAUTH_APPROVED', 'TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING', 'DISCHARGED', 'PREAUTH_REJECTED',
];

/**
 * Where the hospital's discharge papers take the case. With an approved
 * pre-auth the insurer still owes a final approval before the patient leaves,
 * so the case waits in DISCHARGE_AUTH_PENDING. With none — a rejected pre-auth,
 * or a claim raised directly — there is nothing to finally approve.
 */
export const PATH_ON_DISCHARGE_PAPERS: Partial<Record<CaseState, CaseState[]>> = {
  PREAUTH_APPROVED: ['TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING'],
  TREATMENT_ONGOING: ['DISCHARGE_AUTH_PENDING'],
  DISCHARGE_AUTH_PENDING: [],
  INTAKE_RECEIVED: ['DISCHARGED'],
  PREAUTH_REJECTED: ['DISCHARGED'],
  DISCHARGED: [],
};

/** Shortest legal walk between two states, exclusive of `from`. Used where one action spans several edges. */
export const PATH_TO_PREAUTH_SUBMITTED: Partial<Record<CaseState, CaseState[]>> = {
  INTAKE_RECEIVED: ['REGISTERED', 'ELIGIBILITY_VERIFIED', 'PREAUTH_SUBMITTED'],
  REGISTERED: ['ELIGIBILITY_VERIFIED', 'PREAUTH_SUBMITTED'],
  ELIGIBILITY_VERIFIED: ['PREAUTH_SUBMITTED'],
  PREAUTH_QUERIED: ['PREAUTH_SUBMITTED'],
  PREAUTH_SUBMITTED: [],
};
