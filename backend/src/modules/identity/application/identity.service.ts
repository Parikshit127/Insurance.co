import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { IdentityRepository, ScopeWithUser } from '../infrastructure/identity.repository';
import { hashPassword, verifyPassword } from './password';
import { RequestContext, FacilityScope } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';

// Never forward the raw Prisma row for a scope-with-user join — it carries
// passwordHash, which has no business leaving this service.
function toScopeSummary(s: ScopeWithUser) {
  return {
    scopeId: s.id,
    userId: s.user.id,
    email: s.user.email,
    displayName: s.user.displayName,
    isActive: s.user.isActive,
    role: { id: s.role.id, key: s.role.key, name: s.role.name },
    grantedAt: s.grantedAt.toISOString(),
    expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
  };
}

export interface ResolvedAuthContext {
  facilityId: string;
  facilityIds: string[];
  primaryRole: string;
  permissions: Set<string>;
  scopeByFacility: Map<string, FacilityScope>;
}

@Injectable()
export class IdentityService {
  constructor(private readonly repo: IdentityRepository) {}

  async validateCredentials(email: string, password: string): Promise<User | null> {
    const user = await this.repo.findUserByEmail(email);
    if (!user || !user.isActive || !user.passwordHash) return null;
    const ok = await verifyPassword(password, user.passwordHash);
    return ok ? user : null;
  }

  /**
   * Resolves everything AuthGuard needs to build a RequestContext, from the DB —
   * never from the token. `requestedFacilityId` (from X-Facility-Id) only picks
   * which of the user's already-authorized facilities this request targets.
   */
  async resolveAuthContext(userId: string, requestedFacilityId?: string): Promise<ResolvedAuthContext | null> {
    const scopes = await this.repo.findActiveScopesForUser(userId);
    const facilityIds = [...new Set(scopes.map((s) => s.facilityId).filter((id): id is string => !!id))];
    if (facilityIds.length === 0) return null;

    const facilityId = requestedFacilityId && facilityIds.includes(requestedFacilityId)
      ? requestedFacilityId
      : facilityIds[0];

    // Permissions are held per facility: a role granted in one hospital says
    // nothing about another. `actingIn` reads this map when a write targets a
    // case outside the selected facility.
    const scopeByFacility = new Map<string, { role: string; permissions: Set<string> }>();
    for (const scope of scopes) {
      if (!scope.facilityId) continue;
      const entry = scopeByFacility.get(scope.facilityId) ?? { role: scope.role.key, permissions: new Set<string>() };
      for (const rp of scope.role.permissions) entry.permissions.add(rp.permission.key);
      scopeByFacility.set(scope.facilityId, entry);
    }

    const selected = scopeByFacility.get(facilityId)!;

    return {
      facilityId,
      facilityIds,
      primaryRole: selected.role,
      permissions: new Set(selected.permissions),
      scopeByFacility,
    };
  }

  async me(ctx: RequestContext) {
    const user = await this.repo.findUserById(ctx.userId);
    if (!user) throw new NotFoundError('USER_NOT_FOUND');
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      permissions: Array.from(ctx.permissions),
      facilityId: ctx.facilityId,
      facilityIds: ctx.facilityIds,
      primaryRole: ctx.primaryRole,
    };
  }

  listRoles() {
    return this.repo.listRoles();
  }

  async listUsersInFacility(ctx: RequestContext) {
    const scopes = await this.repo.listScopesForFacility(ctx, ctx.facilityId);
    return scopes.map(toScopeSummary);
  }

  async createUserWithScope(
    ctx: RequestContext,
    input: { email: string; displayName: string; password: string; roleId: string },
  ) {
    const existing = await this.repo.findUserByEmail(input.email);
    if (existing) throw new ConflictError('USER_EMAIL_TAKEN', { email: input.email });

    const passwordHash = await hashPassword(input.password);
    const user = await this.repo.createUser({
      email: input.email,
      displayName: input.displayName,
      passwordHash,
    });
    const scope = await this.repo.grantScope(ctx, { userId: user.id, roleId: input.roleId, facilityId: ctx.facilityId });
    return toScopeSummary(scope);
  }

  async grantRoleScope(ctx: RequestContext, userId: string, roleId: string) {
    const user = await this.repo.findUserById(userId);
    if (!user) throw new NotFoundError('USER_NOT_FOUND', { userId });
    const roles = await this.repo.listRoles();
    if (!roles.some((r) => r.id === roleId)) throw new ValidationError('ROLE_NOT_FOUND', { roleId });
    const scope = await this.repo.grantScope(ctx, { userId, roleId, facilityId: ctx.facilityId });
    return toScopeSummary(scope);
  }

  revokeRoleScope(ctx: RequestContext, scopeId: string) {
    return this.repo.revokeScope(ctx, scopeId);
  }
}
