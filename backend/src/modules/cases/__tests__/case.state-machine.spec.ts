import { assertTransition, isTerminal } from '../domain/case.state-machine';
import { InvalidTransitionError } from '../domain/errors';

describe('case state machine', () => {
  it('has no direct PAID -> CLOSED edge at all', () => {
    expect(() =>
      assertTransition('PAID', 'CLOSED', { isReconciled: true }),
    ).toThrow(InvalidTransitionError);
  });

  it('refuses RECONCILED -> CLOSED while the guard is unsatisfied', () => {
    expect(() =>
      assertTransition('RECONCILED', 'CLOSED', { isReconciled: false }),
    ).toThrow(/before it is reconciled/);
  });

  it('refuses WRITTEN_OFF without an authorised human approval', () => {
    expect(() =>
      assertTransition('ACCEPTED_AS_DENIED', 'WRITTEN_OFF', {
        hasWriteOffApproval: false,
      }),
    ).toThrow(/explicit approval/);
  });

  it('allows the reimbursement path to skip pre-auth entirely', () => {
    expect(() =>
      assertTransition('ELIGIBILITY_VERIFIED', 'DISCHARGED', {}),
    ).not.toThrow();
  });

  it('opens a hospital upload in INTAKE_RECEIVED and lets review move it on', () => {
    expect(() => assertTransition('INTAKE_RECEIVED', 'REGISTERED', {})).not.toThrow();
    expect(() => assertTransition('INTAKE_RECEIVED', 'CANCELLED', {})).not.toThrow();
  });

  it('lets a claim uploaded without a pre-auth enter at DISCHARGED', () => {
    expect(() => assertTransition('INTAKE_RECEIVED', 'DISCHARGED', {})).not.toThrow();
  });

  it('does not let an unreviewed upload jump straight to a payer submission', () => {
    expect(() => assertTransition('INTAKE_RECEIVED', 'PREAUTH_SUBMITTED', {})).toThrow(InvalidTransitionError);
    expect(() => assertTransition('INTAKE_RECEIVED', 'CLAIM_SUBMITTED', {})).toThrow(InvalidTransitionError);
  });

  it('has no edges out of any terminal state', () => {
    for (const s of ['CLOSED', 'WRITTEN_OFF', 'CANCELLED'] as const) {
      expect(isTerminal(s)).toBe(true);
    }
  });
});
