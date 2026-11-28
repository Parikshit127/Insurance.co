import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

@Injectable()
export class EligibilityRepository {
  create(tx: Tx, data: Prisma.EligibilityCheckUncheckedCreateInput) {
    return tx.eligibilityCheck.create({ data });
  }

  listForCase(tx: Tx, caseId: string) {
    return tx.eligibilityCheck.findMany({
      where: { caseId },
      orderBy: { requestedAt: 'desc' },
    });
  }

  findCaseForUpdate(tx: Tx, caseId: string) {
    return tx.insuranceCase.findUnique({ where: { id: caseId } });
  }
}
