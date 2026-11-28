import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from '../decorators/permissions.decorator';
import { RequestContext } from '../types/request-context';
import { ForbiddenError } from '../errors/domain.error';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(execCtx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSION_KEY, [
      execCtx.getHandler(),
      execCtx.getClass(),
    ]);
    if (!required?.length) return true;

    const req = execCtx.switchToHttp().getRequest<{ ctx?: RequestContext }>();
    const ctx = req.ctx;

    if (!ctx) {
      throw new ForbiddenError('NO_AUTH_CONTEXT');
    }

    // System contexts bypass permission check; RLS still applies
    if (ctx.permissions.has('*')) return true;

    const ok = required.every((p) => ctx.permissions.has(p));
    if (!ok) {
      throw new ForbiddenError('PERMISSION_DENIED', { required });
    }
    return true;
  }
}
