import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { Prisma } from '@prisma/client';
import { RlsContext, Tx } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { CasesRepository, CaseWithSummary } from '../infrastructure/cases.repository';
import { CaseState, CaseContext } from '../domain/case.types';
import { CaseStage, CASE_STAGES, stageOf } from '../domain/case.stage';
import { assertTransition } from '../domain/case.state-machine';
import { eventTypeFor, CaseEventInput } from '../domain/case.events';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { AuditService } from '../../audit/application/audit.service';
import {
  CreateCaseInput,
  CreateIntakeInput,
  PayerOption,
  PortfolioSummary,
  CaseTotals,
  IntakeKind,
  CaseMode,
  TransitionCaseInput,
  ListCasesQuery,
  CaseSummary,
  WorkQueueResponse,
  WorkQueueItemGroup,
} from '@insurance-os/contracts';

const AWAITING_PAYER_STATES: CaseState[] = ['PREAUTH_SUBMITTED', 'PREAUTH_QUERIED', 'CLAIM_SUBMITTED', 'CLAIM_QUERIED'];
const BREACH_AGE_HOURS = 48;
const DISCHARGE_BREACH_AGE_HOURS = 24;

function ageHours(since: Date, now: Date): number {
  return (now.getTime() - since.getTime()) / (1000 * 60 * 60);
}

function toItemGroup(label: string, rows: CaseWithSummary[]): { total: Decimal; group: WorkQueueItemGroup } {
  const total = rows.reduce(
    (sum, r) => sum.plus(r.claimedAmount ?? r.estimatedAmount ?? new Decimal(0)),
    new Decimal(0),
  );
  return { total, group: { label, count: rows.length, totalValue: total.toFixed(2), caseIds: rows.map((r) => r.id) } };
}

export function toCaseSummary(c: CaseWithSummary): CaseSummary {
  return {
    id: c.id,
    caseNumber: c.caseNumber,
    state: c.state as CaseState,
    mode: c.mode as 'CASHLESS' | 'REIMBURSEMENT',
    intakeKind: c.intakeKind,
    facility: { id: c.facility.id, name: c.facility.name },
    patient: {
      id: c.patient.id,
      fullName: c.patient.fullName,
      uhid: c.patient.uhid,
    },
    payer: {
      id: c.payer.id,
      name: c.payer.name,
      type: c.payer.type,
    },
    estimatedAmount: c.estimatedAmount ? c.estimatedAmount.toString() : null,
    approvedAmount: c.approvedAmount ? c.approvedAmount.toString() : null,
    finalBillAmount: c.finalBillAmount ? c.finalBillAmount.toString() : null,
    claimedAmount: c.claimedAmount ? c.claimedAmount.toString() : null,
    settledAmount: c.settledAmount ? c.settledAmount.toString() : null,
    patientLiability: c.patientLiability ? c.patientLiability.toString() : null,
    openedAt: c.openedAt.toISOString(),
    closedAt: c.closedAt ? c.closedAt.toISOString() : null,
    claimRequestedAt: c.claimRequestedAt ? c.claimRequestedAt.toISOString() : null,
    openQueryCount: c._count.payerQueries,
    slaState: null,
    nextDeadlineAt: null,
  };
}

@Injectable()
export class CasesService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: CasesRepository,
    private readonly outbox: OutboxService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Appends to a case's timeline inside the caller's transaction. Takes the
   * case row lock first: several uploads against one case complete at the same
   * moment, and without the lock they would read the same last sequence.
   * `ctx` must already be scoped to the case's facility (see `actingIn`).
   */
  async appendEvent(tx: Tx, ctx: RequestContext, caseId: string, event: CaseEventInput): Promise<void> {
    if (!(await this.repo.lock(tx, caseId))) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
    const sequence = await this.repo.nextEventSequence(tx, caseId);

    await this.repo.createEvent(tx, {
      facilityId: ctx.facilityId,
      caseId,
      sequence,
      type: event.type,
      fromState: event.fromState,
      toState: event.toState,
      actorUserId: ctx.userId,
      actorRole: ctx.primaryRole,
      actorIp: ctx.ip,
      reason: event.reason,
      correlationId: event.correlationId,
      hash: crypto.randomUUID(), // DEFERRED: hash chaining, ARCHITECTURE.md §6.2
      payload: event.payload as Prisma.InputJsonValue,
    });
  }

  async create(input: CreateCaseInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const caseNumber = await this.numbering.nextReference(tx, ctx.facilityId, 'INS');

      const created = await this.repo.create(tx, {
        facilityId: ctx.facilityId,
        caseNumber,
        state: 'REGISTERED',
        mode: input.mode,
        patientId: input.patientId,
        admissionId: input.admissionId,
        payerId: input.payerId,
        policyId: input.policyId,
        memberId: input.memberId,
        estimatedAmount: input.estimatedAmount ? new Decimal(input.estimatedAmount) : null,
      });

      await this.appendEvent(tx, ctx, created.id, {
        type: 'CASE_REGISTERED',
        toState: 'REGISTERED',
        payload: { payerId: input.payerId, mode: input.mode },
      });

      await this.audit.append(tx, ctx, {
        action: 'CREATE',
        resourceType: 'InsuranceCase',
        resourceId: created.id,
        caseId: created.id,
        changes: { caseNumber, state: 'REGISTERED' },
      });

      await this.outbox.emit(tx, {
        facilityId: ctx.facilityId,
        aggregateType: 'InsuranceCase',
        aggregateId: created.id,
        type: 'case.registered',
        payload: {
          caseId: created.id,
          caseNumber,
          payerId: input.payerId,
          patientId: input.patientId,
          admissionId: input.admissionId,
          mode: input.mode,
        },
        traceId: ctx.traceId,
      });

      return toCaseSummary(created);
    });
  }

  /**
   * Opens a case in INTAKE_RECEIVED inside the caller's transaction, with its
   * first timeline event, audit entry and outbox event. Every way a hospital
   * starts something with us — an uploaded bundle, a pre-auth form filled on
   * the portal — ends up here, so they all get the same number sequence and
   * the same spine. `ctx` must already be scoped to the owning facility.
   */
  async openCase(
    tx: Tx,
    ctx: RequestContext,
    data: {
      kind: IntakeKind;
      mode: CaseMode;
      patientId: string;
      payerId: string;
      policyId?: string;
      memberId?: string;
      estimatedAmount?: Decimal;
    },
  ): Promise<CaseWithSummary> {
    const caseNumber = await this.numbering.nextReference(tx, ctx.facilityId, 'INS');

    const created = await this.repo.create(tx, {
      facilityId: ctx.facilityId,
      caseNumber,
      state: 'INTAKE_RECEIVED',
      mode: data.mode,
      intakeKind: data.kind,
      intakeById: ctx.userId,
      patientId: data.patientId,
      payerId: data.payerId,
      policyId: data.policyId,
      memberId: data.memberId,
      estimatedAmount: data.estimatedAmount ?? null,
    });

    await this.appendEvent(tx, ctx, created.id, {
      type: 'INTAKE_RECEIVED',
      toState: 'INTAKE_RECEIVED',
      payload: { kind: data.kind, payerId: data.payerId, mode: data.mode },
    });

    await this.audit.append(tx, ctx, {
      action: 'CREATE',
      resourceType: 'InsuranceCase',
      resourceId: created.id,
      caseId: created.id,
      changes: { caseNumber, state: 'INTAKE_RECEIVED', intakeKind: data.kind },
    });

    await this.outbox.emit(tx, {
      facilityId: ctx.facilityId,
      aggregateType: 'InsuranceCase',
      aggregateId: created.id,
      type: 'case.intake_received',
      payload: { caseId: created.id, caseNumber, kind: data.kind, payerId: data.payerId },
      traceId: ctx.traceId,
    });

    return created;
  }

  /**
   * A hospital sends a bundle of documents for a patient we have no profile
   * for. The patient row is provisional — a name and a placeholder UHID —
   * until our review of the documents fills it in.
   */
  async intake(input: CreateIntakeInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const payer = await this.repo.findActivePayer(tx, input.payerId);
      if (!payer) throw new ValidationError('PAYER_NOT_FOUND', { payerId: input.payerId });

      const patientNo = await this.numbering.nextReference(tx, ctx.facilityId, 'PENDING');
      const patient = await this.repo.createPatient(tx, {
        facilityId: ctx.facilityId,
        uhid: patientNo,
        fullName: input.patientName,
        phone: input.patientPhone,
        registeredById: ctx.userId,
      });

      const created = await this.openCase(tx, ctx, {
        kind: input.kind,
        mode: input.mode,
        patientId: patient.id,
        payerId: payer.id,
      });

      if (input.note) {
        await this.repo.createNote(tx, {
          facilityId: ctx.facilityId,
          caseId: created.id,
          authorId: ctx.userId,
          body: input.note,
          isInternal: false,
        });
      }

      return toCaseSummary(created);
    });
  }

  listPayers(ctx: RequestContext): Promise<PayerOption[]> {
    return this.rls.run(ctx, (tx) => this.repo.listActivePayers(tx));
  }

  async transition(caseId: string, input: TransitionCaseInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => toCaseSummary(await this.transitionInTx(tx, ctx, caseId, input.toState, input.reason)));
  }

  /**
   * One state-machine edge inside the caller's transaction, so a module can
   * make its own write and the case's move succeed or fail together.
   * `permission` is what the actor must hold in the case's facility: a person
   * recording an insurer's decision needs the right to do that, not a general
   * right to move cases.
   */
  async transitionInTx(
    tx: Tx,
    ctx: RequestContext,
    caseId: string,
    toState: CaseState,
    reason: string,
    permission = 'case:transition',
  ): Promise<CaseWithSummary> {
    const current = await this.repo.findForUpdate(tx, caseId);
    if (!current) throw new NotFoundError('CASE_NOT_FOUND', { caseId });

    // The case's facility, not the request's: ops staff act across hospitals.
    const act = actingIn(ctx, current.facilityId, permission);

    const caseContext: CaseContext = {
      isReconciled: current.state === 'RECONCILED',
      actorHasPermission: (perm) => act.permissions.has(perm) || act.permissions.has('*'),
    };

    assertTransition(current.state as CaseState, toState, caseContext);

    const updated = await this.repo.updateState(tx, caseId, toState);

    await this.appendEvent(tx, act, caseId, {
      type: eventTypeFor(toState),
      fromState: current.state as CaseState,
      toState,
      reason,
      payload: {},
    });

    await this.audit.append(tx, act, {
      action: 'TRANSITION',
      resourceType: 'InsuranceCase',
      resourceId: caseId,
      caseId,
      changes: { state: { from: current.state, to: toState } },
      reason,
    });

    await this.outbox.emit(tx, {
      facilityId: act.facilityId,
      aggregateType: 'InsuranceCase',
      aggregateId: caseId,
      type: `case.${toState.toLowerCase()}`,
      payload: { caseId, from: current.state, to: toState, reason },
      traceId: ctx.traceId,
    });

    return updated;
  }

  /** Counts and rupee totals over every case the caller can see. */
  async summary(ctx: RequestContext): Promise<PortfolioSummary> {
    return this.rls.run(ctx, async (tx) => {
      const zero = () => ({ count: 0, requested: new Decimal(0), approved: new Decimal(0), billed: new Decimal(0), settled: new Decimal(0) });
      type Acc = ReturnType<typeof zero>;
      const add = (
        acc: Acc,
        count: number,
        v: { estimatedAmount: Decimal | null; approvedAmount: Decimal | null; finalBillAmount: Decimal | null; settledAmount: Decimal | null },
      ) => {
        acc.count += count;
        acc.requested = acc.requested.plus(v.estimatedAmount ?? 0);
        acc.approved = acc.approved.plus(v.approvedAmount ?? 0);
        acc.billed = acc.billed.plus(v.finalBillAmount ?? 0);
        acc.settled = acc.settled.plus(v.settledAmount ?? 0);
      };
      const out = (a: Acc): CaseTotals => ({
        count: a.count,
        requested: a.requested.toFixed(2),
        approved: a.approved.toFixed(2),
        billed: a.billed.toFixed(2),
        settled: a.settled.toFixed(2),
      });

      const groups = await this.repo.totalsByStateAndPayer(tx);
      const totals = zero();
      const byStage = new Map<CaseStage, Acc>(CASE_STAGES.map((s) => [s, zero()]));
      const byPayer = new Map<string, Acc>();
      for (const g of groups) {
        add(totals, g._count._all, g._sum);
        add(byStage.get(stageOf(g.state as CaseState))!, g._count._all, g._sum);
        if (!byPayer.has(g.payerId)) byPayer.set(g.payerId, zero());
        add(byPayer.get(g.payerId)!, g._count._all, g._sum);
      }
      const payerName = new Map((await this.repo.payerNames(tx, [...byPayer.keys()])).map((p) => [p.id, p.name]));

      // Last six calendar months, in IST — a case opened at 1 a.m. on the 1st belongs to that month.
      const now = new Date();
      const monthKey = (d: Date) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(d).slice(0, 7);
      const months: string[] = [];
      for (let i = 5; i >= 0; i--) months.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 15))));
      const byMonth = new Map<string, Acc>(months.map((m) => [m, zero()]));
      const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 6, 1));
      for (const row of await this.repo.openedSince(tx, since)) {
        const acc = byMonth.get(monthKey(row.openedAt));
        if (acc) add(acc, 1, row);
      }

      const actionNeeded = await this.repo.listWithOpenQueries(tx);

      return {
        totals: out(totals),
        byStage: CASE_STAGES.map((stage) => ({ stage, ...out(byStage.get(stage)!) })),
        byPayer: [...byPayer.entries()]
          .map(([payerId, acc]) => ({ payerId, payerName: payerName.get(payerId) ?? payerId, ...out(acc) }))
          .sort((a, b) => b.count - a.count),
        byMonth: months.map((month) => ({ month, ...out(byMonth.get(month)!) })),
        openQueries: await this.repo.countOpenQueries(tx),
        actionNeeded: actionNeeded.map(toCaseSummary),
        awaitingDischarge: (await this.repo.listAwaitingDischargePapers(tx)).map(toCaseSummary),
        generatedAt: now.toISOString(),
      };
    });
  }

  /**
   * §6.1's "My Work Queue" — a ranked list of what needs doing, not a
   * dashboard. Real SLA clocks (P0-18) are deferred, so bucketing here is a
   * proxy: time-since-case-opened standing in for time-in-current-state, and
   * case state standing in for which specific clock is running. Good enough
   * to be genuinely useful; not what ships once SLA clocks exist.
   */
  async workQueue(ctx: RequestContext): Promise<WorkQueueResponse> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.listActionable(tx);
      const now = new Date();

      const awaitingPayer = rows.filter((r) => AWAITING_PAYER_STATES.includes(r.state as CaseState));
      const breachingPayer = awaitingPayer.filter((r) => ageHours(r.openedAt, now) > BREACH_AGE_HOURS);
      const followUpPayer = awaitingPayer.filter((r) => ageHours(r.openedAt, now) <= BREACH_AGE_HOURS);

      const dischargePending: CaseWithSummary[] = [];
      const breachingDischarge = dischargePending.filter((r) => ageHours(r.openedAt, now) > DISCHARGE_BREACH_AGE_HOURS);
      const dischargeToday = dischargePending.filter((r) => ageHours(r.openedAt, now) <= DISCHARGE_BREACH_AGE_HOURS);

      const newUploads = rows.filter((r) => r.state === 'INTAKE_RECEIVED');
      const claimsToBuild = rows.filter(
        (r) => r.state === 'DISCHARGED',
      );
      const finalApprovals = rows.filter((r) => r.state === 'DISCHARGE_AUTH_PENDING');
      const awaitingPayment = rows.filter((r) => r.state === 'PAYMENT_PENDING');
      const needsEligibility = rows.filter((r) => r.state === 'REGISTERED');
      const needsPreauth = rows.filter((r) => r.state === 'ELIGIBILITY_VERIFIED');

      const breachingGroups = [
        toItemGroup('Awaiting payer response, overdue', breachingPayer),
        toItemGroup('Discharge authorization overdue', breachingDischarge),
      ].filter((g) => g.group.count > 0);

      const todayGroups = [
        toItemGroup('New hospital requests to review', newUploads),
        toItemGroup('Discharge papers in — get the final approval', finalApprovals),
        toItemGroup('Discharged — submit the claim', claimsToBuild),
        toItemGroup('Claim approved — payment awaited', awaitingPayment),
        toItemGroup('Eligibility check needed', needsEligibility),
        toItemGroup('Pre-authorization to submit', needsPreauth),
        toItemGroup('Discharge expected today', dischargeToday),
      ].filter((g) => g.group.count > 0);

      const followUpGroups = [toItemGroup('Awaiting payer response', followUpPayer)].filter((g) => g.group.count > 0);

      const sumOf = (groups: { total: Decimal }[]) => groups.reduce((s, g) => s.plus(g.total), new Decimal(0));

      return {
        groups: [
          { bucket: 'BREACHING_NOW' as const, totalValue: sumOf(breachingGroups).toFixed(2), items: breachingGroups.map((g) => g.group) },
          { bucket: 'TODAY' as const, totalValue: sumOf(todayGroups).toFixed(2), items: todayGroups.map((g) => g.group) },
          { bucket: 'FOLLOW_UP' as const, totalValue: sumOf(followUpGroups).toFixed(2), items: followUpGroups.map((g) => g.group) },
        ],
        generatedAt: now.toISOString(),
      };
    });
  }

  async list(q: ListCasesQuery, ctx: RequestContext): Promise<CaseSummary[]> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.list(tx, q);
      return rows.map(toCaseSummary);
    });
  }

  async getDetail(id: string, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findById(tx, id);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { id });
      return toCaseSummary(found);
    });
  }

  async timeline(id: string, ctx: RequestContext) {
    return this.rls.run(ctx, async (tx) => {
      return this.repo.listEvents(tx, id);
    });
  }
}
