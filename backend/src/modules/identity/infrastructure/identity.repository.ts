import { Injectable } from '@nestjs/common';
import { User } from '@prisma/client';
import { PrismaService } from '../../../infrastructure/postgres/prisma.service';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { RequestContext } from '../../../common/types/request-context';

const SCOPE_WITH_ROLE = {
  role: { include: { permissions: { include: { permission: true } } } },
} as const;

export type ScopeWithRole = Awaited<ReturnType<IdentityRepository['findActiveScopesForUser']>>[number];
export type ScopeWithUser = Awaited<ReturnType<IdentityRepository['listScopesForFacility']>>[number];

@Injectable()
export class IdentityRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rls: RlsContext,
  ) {}

  // User/Role/Permission are global (non-tenant) tables — no facilityId column,
  // not subject to RLS. Safe to query directly.
  findUserByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findUserById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  createUser(data: { email: string; displayName: string; passwordHash: string }): Promise<User> {
    return this.prisma.user.create({
      data: { ...data, subject: `local:${data.email}` },
    });
  }

  listRoles() {
    return this.prisma.role.findMany({ orderBy: { name: 'asc' } });
  }

  // user_role_scope IS tenant-adjacent (nullable-facility RLS shape). A user can
  // always read their own rows regardless of facility (see 02_rls.sql) — that's
  // exactly the bootstrap this method performs.
  findActiveScopesForUser(userId: string) {
    return this.rls.runAsUser(userId, (tx) =>
      tx.userRoleScope.findMany({
        where: {
          userId,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        include: SCOPE_WITH_ROLE,
      }),
    );
  }

  listScopesForFacility(ctx: RequestContext, facilityId: string) {
    return this.rls.run(ctx, (tx) =>
      tx.userRoleScope.findMany({
        where: { facilityId },
        include: { user: true, role: true },
        orderBy: { grantedAt: 'desc' },
      }),
    );
  }

  grantScope(
    ctx: RequestContext,
    input: { userId: string; roleId: string; facilityId: string },
  ) {
    return this.rls.run(ctx, (tx) =>
      tx.userRoleScope.create({
        data: {
          userId: input.userId,
          roleId: input.roleId,
          facilityId: input.facilityId,
          grantedBy: ctx.userId,
        },
        include: { user: true, role: true },
      }),
    );
  }

  // No hard deletes on domain tables — a revoke sets expiresAt, it never removes the row.
  revokeScope(ctx: RequestContext, scopeId: string) {
    return this.rls.run(ctx, (tx) =>
      tx.userRoleScope.update({
        where: { id: scopeId },
        data: { expiresAt: new Date() },
      }),
    );
  }
}
