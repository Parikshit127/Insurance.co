import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { RequestContext } from '../types/request-context';
import { ForbiddenError } from '../errors/domain.error';

@Injectable()
export class FacilityScopeGuard implements CanActivate {
  canActivate(execCtx: ExecutionContext): boolean {
    const req = execCtx.switchToHttp().getRequest<{ ctx?: RequestContext; params?: { facilityId?: string } }>();
    const ctx = req.ctx;

    if (!ctx) return true;

    // Check if target facility in request parameters / body is inside the user's authorized facility scope
    const targetFacility = req.params?.facilityId || ctx.facilityId;
    if (targetFacility && !ctx.facilityIds.includes(targetFacility) && !ctx.facilityIds.includes('*')) {
      throw new ForbiddenError('FACILITY_OUT_OF_SCOPE', {
        requestedFacility: targetFacility,
        allowedFacilities: ctx.facilityIds,
      });
    }

    return true;
  }
}
