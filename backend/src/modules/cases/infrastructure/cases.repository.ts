import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';
import { CaseState } from '../domain/case.types';
import { ListCasesQuery } from '@insurance-os/contracts';

export const CASE_SUMMARY_INCLUDE = {
  patient: { select: { id: true, fullName: true, uhid: true } },
  payer: { select: { id: true, name: true, type: true } },
  facility: { select: { id: true, name: true } },
  // Queries still waiting on an answer — what puts a case in "action needed".
  _count: { select: { payerQueries: { where: { state: { in: ['OPEN', 'IN_PROGRESS'] } } } } },
} satisfies Prisma.InsuranceCaseInclude;

export type CaseWithSummary = Prisma.InsuranceCaseGetPayload<{
  include: typeof CASE_SUMMARY_INCLUDE;
}>;

@Injectable()
export class CasesRepository {
  async create(tx: Tx, data: Prisma.InsuranceCaseUncheckedCreateInput): Promise<CaseWithSummary> {
    return tx.insuranceCase.create({
      data,
      include: CASE_SUMMARY_INCLUDE,
    });
  }

  /** Locks the case row for the rest of the transaction. False if it is not visible. */
  async lock(tx: Tx, id: string): Promise<boolean> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM insurance_case WHERE id = ${id} FOR UPDATE
    `;
    return rows.length > 0;
  }

  async findForUpdate(tx: Tx, id: string): Promise<CaseWithSummary | null> {
    if (!(await this.lock(tx, id))) return null;
    return this.findById(tx, id);
  }

  async nextEventSequence(tx: Tx, caseId: string): Promise<number> {
    const last = await tx.caseEvent.findFirst({
      where: { caseId },
      orderBy: { sequence: 'desc' },
      select: { sequence: true },
    });
    return (last?.sequence ?? 0) + 1;
  }

  createEvent(tx: Tx, data: Prisma.CaseEventUncheckedCreateInput) {
    return tx.caseEvent.create({ data });
  }

  listEvents(tx: Tx, caseId: string) {
    return tx.caseEvent.findMany({ where: { caseId }, orderBy: { sequence: 'asc' } });
  }

  createPatient(tx: Tx, data: Prisma.PatientUncheckedCreateInput) {
    return tx.patient.create({ data });
  }

  createNote(tx: Tx, data: Prisma.CaseNoteUncheckedCreateInput) {
    return tx.caseNote.create({ data });
  }

  update(tx: Tx, id: string, data: Prisma.InsuranceCaseUncheckedUpdateInput): Promise<CaseWithSummary> {
    return tx.insuranceCase.update({ where: { id }, data, include: CASE_SUMMARY_INCLUDE });
  }

  listWithOpenQueries(tx: Tx): Promise<CaseWithSummary[]> {
    return tx.insuranceCase.findMany({
      where: { payerQueries: { some: { state: { in: ['OPEN', 'IN_PROGRESS'] } } } },
      include: CASE_SUMMARY_INCLUDE,
      orderBy: { openedAt: 'asc' },
      take: 50,
    });
  }

  listAwaitingDischargePapers(tx: Tx): Promise<CaseWithSummary[]> {
    return tx.insuranceCase.findMany({
      where: { state: { in: ['PREAUTH_APPROVED', 'TREATMENT_ONGOING'] }, claimRequestedAt: null },
      include: CASE_SUMMARY_INCLUDE,
      orderBy: { openedAt: 'asc' },
      take: 50,
    });
  }

  countOpenQueries(tx: Tx): Promise<number> {
    return tx.payerQuery.count({ where: { state: { in: ['OPEN', 'IN_PROGRESS'] } } });
  }

  /** Counts and sums per (state, payer) — the database does the arithmetic, not the API. */
  totalsByStateAndPayer(tx: Tx) {
    return tx.insuranceCase.groupBy({
      by: ['state', 'payerId'],
      _count: { _all: true },
      _sum: { estimatedAmount: true, approvedAmount: true, finalBillAmount: true, settledAmount: true },
    });
  }

  openedSince(tx: Tx, since: Date) {
    return tx.insuranceCase.findMany({
      where: { openedAt: { gte: since } },
      select: { openedAt: true, estimatedAmount: true, approvedAmount: true, finalBillAmount: true, settledAmount: true },
    });
  }

  payerNames(tx: Tx, ids: string[]) {
    return tx.payer.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  }

  // Payer is a global master table — no facility_id, not subject to RLS.
  findActivePayer(tx: Tx, id: string) {
    return tx.payer.findFirst({ where: { id, isActive: true } });
  }

  listActivePayers(tx: Tx) {
    return tx.payer.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true, type: true },
      orderBy: { name: 'asc' },
    });
  }

  async findById(tx: Tx, id: string): Promise<CaseWithSummary | null> {
    return tx.insuranceCase.findUnique({
      where: { id },
      include: CASE_SUMMARY_INCLUDE,
    });
  }

  async updateState(tx: Tx, id: string, state: CaseState): Promise<CaseWithSummary> {
    return tx.insuranceCase.update({
      where: { id },
      data: { state },
      include: CASE_SUMMARY_INCLUDE,
    });
  }

  async listActionable(tx: Tx): Promise<CaseWithSummary[]> {
    return tx.insuranceCase.findMany({
      where: { state: { notIn: ['CLOSED', 'CANCELLED', 'WRITTEN_OFF', 'RECONCILED'] } },
      include: CASE_SUMMARY_INCLUDE,
      orderBy: { openedAt: 'asc' },
      take: 500,
    });
  }

  async list(tx: Tx, q: ListCasesQuery): Promise<CaseWithSummary[]> {
    return tx.insuranceCase.findMany({
      where: {
        state: q.state ? { in: q.state } : undefined,
        payerId: q.payerId ? { in: q.payerId } : undefined,
        patientId: q.patientId,
        OR: q.search
          ? [
              { caseNumber: { contains: q.search, mode: 'insensitive' } },
              { patient: { fullName: { contains: q.search, mode: 'insensitive' } } },
              { patient: { uhid: { contains: q.search, mode: 'insensitive' } } },
            ]
          : undefined,
        openedAt: q.from ? { gte: q.from, lte: q.to } : undefined,
      },
      include: CASE_SUMMARY_INCLUDE,
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
      cursor: q.cursor ? { id: q.cursor } : undefined,
      skip: q.cursor ? 1 : 0,
      take: Math.min(q.limit ?? 50, 200),
    });
  }
}
