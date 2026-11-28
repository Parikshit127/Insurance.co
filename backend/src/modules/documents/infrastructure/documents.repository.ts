import { Injectable } from '@nestjs/common';
import { Prisma, ScanState } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const DOCUMENT_WITH_CURRENT = {
  versions: { orderBy: { version: 'desc' as const }, take: 1 },
} as const;

export type DocumentWithCurrent = Prisma.DocumentGetPayload<{ include: typeof DOCUMENT_WITH_CURRENT }>;

@Injectable()
export class DocumentsRepository {
  create(tx: Tx, data: Prisma.DocumentUncheckedCreateInput): Promise<DocumentWithCurrent> {
    return tx.document.create({ data, include: DOCUMENT_WITH_CURRENT });
  }

  findById(tx: Tx, id: string): Promise<DocumentWithCurrent | null> {
    return tx.document.findUnique({ where: { id }, include: DOCUMENT_WITH_CURRENT });
  }

  listForCase(tx: Tx, caseId: string): Promise<DocumentWithCurrent[]> {
    return tx.document.findMany({
      where: { caseId },
      include: DOCUMENT_WITH_CURRENT,
      orderBy: { createdAt: 'asc' },
    });
  }

  createVersion(tx: Tx, data: Prisma.DocumentVersionUncheckedCreateInput) {
    return tx.documentVersion.create({ data });
  }

  setScanState(tx: Tx, id: string, scanState: ScanState): Promise<DocumentWithCurrent> {
    return tx.document.update({ where: { id }, data: { scanState }, include: DOCUMENT_WITH_CURRENT });
  }
}
