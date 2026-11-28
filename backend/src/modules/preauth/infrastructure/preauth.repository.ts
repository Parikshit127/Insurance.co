import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const PREAUTH_WITH_ITEMS = {
  items: true,
  responses: { orderBy: { receivedAt: 'desc' as const }, take: 1 },
} as const;

const PREAUTH_FULL = {
  items: true,
  form: true,
  responses: { orderBy: { receivedAt: 'desc' as const } },
} satisfies Prisma.PreAuthorizationInclude;

export type PreAuthFull = Prisma.PreAuthorizationGetPayload<{ include: typeof PREAUTH_FULL }>;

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

  listDetailForCase(tx: Tx, caseId: string): Promise<PreAuthFull[]> {
    return tx.preAuthorization.findMany({ where: { caseId }, include: PREAUTH_FULL, orderBy: { createdAt: 'desc' } });
  }

  findFull(tx: Tx, id: string): Promise<PreAuthFull | null> {
    return tx.preAuthorization.findUnique({ where: { id }, include: PREAUTH_FULL });
  }

  update(tx: Tx, id: string, data: Prisma.PreAuthorizationUncheckedUpdateInput): Promise<PreAuthFull> {
    return tx.preAuthorization.update({ where: { id }, data, include: PREAUTH_FULL });
  }

  createResponse(tx: Tx, data: Prisma.PreAuthResponseUncheckedCreateInput) {
    return tx.preAuthResponse.create({ data });
  }

  setCaseApprovedAmount(tx: Tx, caseId: string, approvedAmount: Prisma.Decimal | null) {
    return tx.insuranceCase.update({ where: { id: caseId }, data: { approvedAmount } });
  }

  findCase(tx: Tx, caseId: string) {
    return tx.insuranceCase.findUnique({ where: { id: caseId } });
  }
}
