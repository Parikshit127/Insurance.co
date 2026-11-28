import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const WITH_TX = { transactions: { include: { utr: true } } } satisfies Prisma.PaymentInclude;
export type PaymentWithTx = Prisma.PaymentGetPayload<{ include: typeof WITH_TX }>;

@Injectable()
export class PaymentsRepository {
  findUtr(tx: Tx, facilityId: string, utr: string) {
    return tx.utrRecord.findUnique({ where: { facilityId_utr: { facilityId, utr } } });
  }

  createUtr(tx: Tx, data: Prisma.UtrRecordUncheckedCreateInput) {
    return tx.utrRecord.create({ data });
  }

  create(tx: Tx, data: Prisma.PaymentUncheckedCreateInput): Promise<PaymentWithTx> {
    return tx.payment.create({ data, include: WITH_TX });
  }

  listForCase(tx: Tx, caseId: string): Promise<PaymentWithTx[]> {
    return tx.payment.findMany({ where: { caseId }, include: WITH_TX, orderBy: { receivedAt: 'asc' } });
  }

  latestClaimId(tx: Tx, caseId: string) {
    return tx.claim.findFirst({ where: { caseId }, select: { id: true }, orderBy: { claimNumber: 'desc' } });
  }
}
