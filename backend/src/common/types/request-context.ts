// src/common/types/request-context.ts
import { ForbiddenError } from '../errors/domain.error';

export interface FacilityScope {
  role: string;
  permissions: ReadonlySet<string>;
}

export interface RequestContext {
  /** OIDC sub — the authenticated user's stable identifier */
  userId: string;
  /** The facility the current request is scoped to */
  facilityId: string;
  /** All facility IDs the user may access (for RLS SET) */
  facilityIds: string[];
  /** The user's primary role key in the current facility */
  primaryRole: string;
  /** All permission keys effective for this user + facility */
  permissions: Set<string>;
  /** Role and permissions per facility in `facilityIds` — see `actingIn` */
  scopeByFacility: ReadonlyMap<string, FacilityScope>;
  /** HTTP request ID (X-Request-Id or generated) */
  requestId: string;
  /** OpenTelemetry trace ID — propagated to queues */
  traceId: string;
  /** OIDC session ID */
  sessionId: string;
  /** Client IP (from X-Forwarded-For or socket) */
  ip: string;
  /** User-Agent */
  userAgent?: string;
}

/**
 * Re-scopes a context to the facility that owns the record being acted on.
 *
 * Ops staff work one queue across many hospitals, so the facility a write
 * belongs to comes from the case, not from whichever facility the request
 * happened to select. Every write to an existing case goes through this: it
 * refuses a facility outside the user's scope, and re-checks `required`
 * against the permissions the user holds in THAT facility — holding a
 * permission in hospital A grants nothing in hospital B.
 */
export function actingIn(ctx: RequestContext, facilityId: string, ...required: string[]): RequestContext {
  const scope = ctx.scopeByFacility.get(facilityId);
  if (!scope || !ctx.facilityIds.includes(facilityId)) {
    throw new ForbiddenError('FACILITY_OUT_OF_SCOPE', { requestedFacility: facilityId });
  }

  if (!scope.permissions.has('*')) {
    const missing = required.filter((p) => !scope.permissions.has(p));
    if (missing.length > 0) {
      throw new ForbiddenError('PERMISSION_DENIED', { required: missing, facilityId });
    }
  }

  return { ...ctx, facilityId, primaryRole: scope.role, permissions: new Set(scope.permissions) };
}

/** Context used by background job processors when there is no HTTP request */
export function systemContext(
  facilityId: string,
  actor: string,
  traceId = 'system',
): RequestContext {
  const permissions = new Set(['*']);   // system bypasses RBAC; RLS still applies
  return {
    userId:      actor,
    facilityId,
    facilityIds: [facilityId],
    primaryRole: actor,
    permissions,
    scopeByFacility: new Map([[facilityId, { role: actor, permissions }]]),
    requestId:   crypto.randomUUID(),
    traceId,
    sessionId:   'system',
    ip:          '127.0.0.1',
  };
}
