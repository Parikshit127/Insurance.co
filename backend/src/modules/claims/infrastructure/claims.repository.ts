import { Injectable } from '@nestjs/common';
import { DocumentType } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

@Injectable()
export class ClaimsRepository {
  /** Which of `types` have at least one clean, fully uploaded document on the case. */
  async presentDocumentTypes(tx: Tx, caseId: string, types: DocumentType[]): Promise<DocumentType[]> {
    const rows = await tx.document.findMany({
      where: { caseId, scanState: 'CLEAN', type: { in: types } },
      select: { type: true },
      distinct: ['type'],
    });
    return rows.map((r) => r.type);
  }
}
