import { Injectable } from '@nestjs/common';
import { DocumentType, Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const WITH_AUTHS = { finalAuths: { orderBy: { receivedAt: 'desc' as const } } } satisfies Prisma.DischargeRequestInclude;
export type DischargeRequestWithAuths = Prisma.DischargeRequestGetPayload<{ include: typeof WITH_AUTHS }>;

@Injectable()
export class DischargeRepository {
  /** Which of `types` have at least one clean, fully uploaded document on the case. */
  async presentDocumentTypes(tx: Tx, caseId: string, types: DocumentType[]): Promise<DocumentType[]> {
    const rows = await tx.document.findMany({
      where: { caseId, scanState: 'CLEAN', type: { in: types } },
      select: { type: true },
      distinct: ['type'],
    });
    return rows.map((r) => r.type);
  }

  create(tx: Tx, data: Prisma.DischargeRequestUncheckedCreateInput) {
    return tx.dischargeRequest.create({ data });
  }

  latestForCase(tx: Tx, caseId: string): Promise<DischargeRequestWithAuths | null> {
    return tx.dischargeRequest.findFirst({ where: { caseId }, include: WITH_AUTHS, orderBy: { submittedAt: 'desc' } });
  }

  createFinalAuthorisation(tx: Tx, data: Prisma.FinalAuthorizationUncheckedCreateInput) {
    return tx.finalAuthorization.create({ data });
  }

  setState(tx: Tx, id: string, state: 'RESPONDED') {
    return tx.dischargeRequest.update({ where: { id }, data: { state } });
  }
}
