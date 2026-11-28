export type CaseState =
  | 'INTAKE_RECEIVED'
  | 'REGISTERED'
  | 'ELIGIBILITY_VERIFIED'
  | 'PREAUTH_SUBMITTED'
  | 'PREAUTH_QUERIED'
  | 'PREAUTH_APPROVED'
  | 'PREAUTH_REJECTED'
  | 'TREATMENT_ONGOING'
  | 'DISCHARGE_AUTH_PENDING'
  | 'DISCHARGED'
  | 'CLAIM_SUBMITTED'
  | 'CLAIM_QUERIED'
  | 'CLAIM_APPROVED'
  | 'CLAIM_DENIED'
  | 'APPEAL_PENDING'
  | 'APPEAL_DECIDED'
  | 'ACCEPTED_AS_DENIED'
  | 'PAYMENT_PENDING'
  | 'PAID'
  | 'RECOVERY_PENDING'
  | 'RECONCILED'
  | 'WRITTEN_OFF'
  | 'CLOSED'
  | 'CANCELLED';

export interface CaseContext {
  isReconciled?: boolean;
  hasWriteOffApproval?: boolean;
  actorHasPermission?: (permission: string) => boolean;
}
