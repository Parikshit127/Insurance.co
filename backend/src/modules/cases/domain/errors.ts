import { DomainError } from '../../../common/errors/domain.error';

export class InvalidTransitionError extends DomainError {
  constructor(from: string, to: string, reason?: string) {
    super(
      'INVALID_STATE_TRANSITION',
      { from, to, reason },
      reason ? `Cannot transition from ${from} to ${to}: ${reason}` : `No transition from ${from} to ${to}`,
    );
    this.name = 'InvalidTransitionError';
  }
}
