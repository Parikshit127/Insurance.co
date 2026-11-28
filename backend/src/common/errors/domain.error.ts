// src/common/errors/domain.error.ts

export class DomainError extends Error {
  constructor(
    public readonly code: string,
    public readonly details?: Record<string, unknown>,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'DomainError';
  }
}

export class NotFoundError extends DomainError {
  constructor(code: string, details?: Record<string, unknown>) {
    super(code, details, `Resource not found: ${code}`);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends DomainError {
  constructor(code: string, details?: Record<string, unknown>) {
    super(code, details, `Conflict: ${code}`);
    this.name = 'ConflictError';
  }
}

export class ForbiddenError extends DomainError {
  constructor(code: string, details?: Record<string, unknown>) {
    super(code, details, `Forbidden: ${code}`);
    this.name = 'ForbiddenError';
  }
}

export class UnauthorizedError extends DomainError {
  constructor(code: string, details?: Record<string, unknown>) {
    super(code, details, `Unauthorized: ${code}`);
    this.name = 'UnauthorizedError';
  }
}

export class ValidationError extends DomainError {
  constructor(code: string, details?: Record<string, unknown>) {
    super(code, details, `Validation failed: ${code}`);
    this.name = 'ValidationError';
  }
}

export class InvalidTransitionError extends DomainError {
  constructor(from: string, to: string, reason?: string) {
    super(
      'INVALID_STATE_TRANSITION',
      { from, to, reason },
      reason
        ? `Cannot transition from ${from} to ${to}: ${reason}`
        : `No transition from ${from} to ${to}`,
    );
    this.name = 'InvalidTransitionError';
  }
}
