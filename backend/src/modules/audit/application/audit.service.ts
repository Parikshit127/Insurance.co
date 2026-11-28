import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { RequestContext } from '../../../common/types/request-context';

export interface AuditEntry {
  action: string;
  resourceType: string;
  resourceId?: string;
  caseId?: string;
  changes?: Record<string, unknown>;
  reason?: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly numbering: NumberingService) {}

  /**
   * Appends inside the caller's transaction — a rolled-back write must not
   * leave an audit entry behind. `ctx.facilityId` must already be the facility
   * that owns the record (see `actingIn`).
   *
   * DEFERRED: `hash` is a placeholder and `prevHash` is unset. Hash chaining
   * (ARCHITECTURE.md §6.2) replaces the body of this one method; call sites
   * do not change.
   */
  async append(tx: Tx, ctx: RequestContext, entry: AuditEntry): Promise<void> {
    const sequence = await this.numbering.next(tx, ctx.facilityId, 'audit');
    await tx.auditLog.create({
      data: {
        facilityId: ctx.facilityId,
        sequence: BigInt(sequence),
        actorUserId: ctx.userId,
        actorRole: ctx.primaryRole,
        actorIp: ctx.ip,
        sessionId: ctx.sessionId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        caseId: entry.caseId,
        changesJson: entry.changes as Prisma.InputJsonValue | undefined,
        reason: entry.reason,
        traceId: ctx.traceId,
        hash: crypto.randomUUID(),
      },
    });
  }
}
