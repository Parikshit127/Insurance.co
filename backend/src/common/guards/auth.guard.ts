import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RequestContext } from '../types/request-context';
import { UnauthorizedError } from '../errors/domain.error';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthService } from '../../modules/identity/application/auth.service';
import { IdentityService } from '../../modules/identity/application/identity.service';

/**
 * No code path here reads role, facility, or user identity from a request
 * header. `Authorization: Bearer` names WHO is asking (verified JWT); every
 * permission and facility this user may act as comes from a fresh DB read via
 * IdentityService. `X-Facility-Id` only SELECTS which of the user's already-
 * authorized facilities this request targets — it cannot grant access to one
 * it isn't in (see IdentityService.resolveAuthContext).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
    private readonly identityService: IdentityService,
  ) {}

  async canActivate(execCtx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      execCtx.getHandler(),
      execCtx.getClass(),
    ]);
    if (isPublic) return true;

    const req = execCtx.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      ctx?: RequestContext;
    }>();

    const authHeader = req.headers['authorization'];
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice('Bearer '.length) : undefined;
    if (!token) throw new UnauthorizedError('AUTH_TOKEN_MISSING');

    const claims = await this.authService.verify(token);

    const requestedFacilityId = req.headers['x-facility-id'];
    const resolved = await this.identityService.resolveAuthContext(claims.sub, requestedFacilityId);
    if (!resolved) throw new UnauthorizedError('AUTH_NO_FACILITY_SCOPE');

    req.ctx = {
      userId: claims.sub,
      facilityId: resolved.facilityId,
      facilityIds: resolved.facilityIds,
      primaryRole: resolved.primaryRole,
      permissions: resolved.permissions,
      scopeByFacility: resolved.scopeByFacility,
      requestId: req.headers['x-request-id'] || crypto.randomUUID(),
      traceId: req.headers['traceparent'] || req.headers['x-trace-id'] || crypto.randomUUID(),
      sessionId: crypto.randomUUID(),
      ip: req.headers['x-forwarded-for'] || '127.0.0.1',
      userAgent: req.headers['user-agent'],
    };

    return true;
  }
}
