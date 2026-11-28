import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const WITH_RESPONSES = { responses: { orderBy: { createdAt: 'asc' as const } } } satisfies Prisma.PayerQueryInclude;
export type QueryWithResponses = Prisma.PayerQueryGetPayload<{ include: typeof WITH_RESPONSES }>;

@Injectable()
export class QueriesRepository {
  create(tx: Tx, data: Prisma.PayerQueryUncheckedCreateInput): Promise<QueryWithResponses> {
    return tx.payerQuery.create({ data, include: WITH_RESPONSES });
  }

  findById(tx: Tx, id: string): Promise<QueryWithResponses | null> {
    return tx.payerQuery.findUnique({ where: { id }, include: WITH_RESPONSES });
  }

  listForCase(tx: Tx, caseId: string): Promise<QueryWithResponses[]> {
    return tx.payerQuery.findMany({ where: { caseId }, include: WITH_RESPONSES, orderBy: { receivedAt: 'desc' } });
  }

  update(tx: Tx, id: string, data: Prisma.PayerQueryUncheckedUpdateInput): Promise<QueryWithResponses> {
    return tx.payerQuery.update({ where: { id }, data, include: WITH_RESPONSES });
  }

  createResponse(tx: Tx, data: Prisma.QueryResponseUncheckedCreateInput) {
    return tx.queryResponse.create({ data });
  }

  countUnclosedFromPayer(tx: Tx, caseId: string): Promise<number> {
    return tx.payerQuery.count({ where: { caseId, fromPayer: true, state: { notIn: ['CLOSED', 'EXPIRED'] } } });
  }
}
