import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const PREAUTH_WITH_ITEMS = {
  items: true,
  responses: { orderBy: { receivedAt: 'desc' as const }, take: 1 },
} as const;

export type PreAuthWithItems = Prisma.PreAuthorizationGetPayload<{ include: typeof PREAUTH_WITH_ITEMS }>;

@Injectable()
export class PreauthRepository {
  create(tx: Tx, data: Prisma.PreAuthorizationUncheckedCreateInput): Promise<PreAuthWithItems> {
    return tx.preAuthorization.create({ data, include: PREAUTH_WITH_ITEMS });
  }

  listForCase(tx: Tx, caseId: string): Promise<PreAuthWithItems[]> {
    return tx.preAuthorization.findMany({
      where: { caseId },
      include: PREAUTH_WITH_ITEMS,
      orderBy: { submittedAt: 'desc' },
    });
  }

  findCase(tx: Tx, caseId: string) {
    return tx.insuranceCase.findUnique({ where: { id: caseId } });
  }
}
