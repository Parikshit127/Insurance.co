import { SetMetadata } from '@nestjs/common';

export const PERMISSION_KEY = 'permissions';

/** Decorator — marks a route with required permission keys.
 *  Checked by PermissionGuard against the user's effective permissions. */
export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(PERMISSION_KEY, permissions);

export const IDEMPOTENT_KEY = 'idempotent';
/** Decorator — marks a route as idempotent.
 *  The IdempotencyInterceptor will replay a stored response if the key matches. */
export const Idempotent = () => SetMetadata(IDEMPOTENT_KEY, true);
