import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const FULL = {
  submissions: { orderBy: { submittedAt: 'desc' as const }, take: 1 },
  responses: { orderBy: { receivedAt: 'desc' as const } },
} satisfies Prisma.ClaimInclude;
export type ClaimFull = Prisma.ClaimGetPayload<{ include: typeof FULL }>;

@Injectable()
export class ClaimsRepository {
  create(tx: Tx, data: Prisma.ClaimUncheckedCreateInput): Promise<ClaimFull> {
    return tx.claim.create({ data, include: FULL });
  }

  latestForCase(tx: Tx, caseId: string): Promise<ClaimFull | null> {
    return tx.claim.findFirst({ where: { caseId }, include: FULL, orderBy: { claimNumber: 'desc' } });
  }

  update(tx: Tx, id: string, data: Prisma.ClaimUncheckedUpdateInput): Promise<ClaimFull> {
    return tx.claim.update({ where: { id }, data, include: FULL });
  }

  createResponse(tx: Tx, data: Prisma.ClaimResponseUncheckedCreateInput) {
    return tx.claimResponse.create({ data });
  }
}
