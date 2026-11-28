import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { Prisma } from '@prisma/client';
import { RlsContext, Tx } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { CasesRepository, CaseWithSummary } from '../infrastructure/cases.repository';
import { CaseState, CaseContext } from '../domain/case.types';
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

function toSummary(c: CaseWithSummary): CaseSummary {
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
    approvedAmount: c.approvedAmount ? c.approvedAmount.toString() : null,
    claimedAmount: c.claimedAmount ? c.claimedAmount.toString() : null,
    settledAmount: c.settledAmount ? c.settledAmount.toString() : null,
    patientLiability: c.patientLiability ? c.patientLiability.toString() : null,
    openedAt: c.openedAt.toISOString(),
    closedAt: c.closedAt ? c.closedAt.toISOString() : null,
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

      return toSummary(created);
    });
  }

  /**
   * A hospital opens a request. The case exists from this moment, in
   * INTAKE_RECEIVED, so the hospital has a number to quote and every document
   * uploaded next attaches to it. The patient row is provisional — a name and
   * a placeholder UHID — until our review of the documents fills it in.
   */
  async intake(input: CreateIntakeInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const payer = await this.repo.findActivePayer(tx, input.payerId);
      if (!payer) throw new ValidationError('PAYER_NOT_FOUND', { payerId: input.payerId });

      const caseNumber = await this.numbering.nextReference(tx, ctx.facilityId, 'INS');

      const patient = await this.repo.createPatient(tx, {
        facilityId: ctx.facilityId,
        uhid: `PENDING-${caseNumber}`,
        fullName: input.patientName,
        phone: input.patientPhone,
      });

      const created = await this.repo.create(tx, {
        facilityId: ctx.facilityId,
        caseNumber,
        state: 'INTAKE_RECEIVED',
        mode: input.mode,
        intakeKind: input.kind,
        intakeById: ctx.userId,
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

      await this.appendEvent(tx, ctx, created.id, {
        type: 'INTAKE_RECEIVED',
        toState: 'INTAKE_RECEIVED',
        payload: { kind: input.kind, payerId: payer.id, mode: input.mode },
      });

      await this.audit.append(tx, ctx, {
        action: 'CREATE',
        resourceType: 'InsuranceCase',
        resourceId: created.id,
        caseId: created.id,
        changes: { caseNumber, state: 'INTAKE_RECEIVED', intakeKind: input.kind },
      });

      await this.outbox.emit(tx, {
        facilityId: ctx.facilityId,
        aggregateType: 'InsuranceCase',
        aggregateId: created.id,
        type: 'case.intake_received',
        payload: { caseId: created.id, caseNumber, kind: input.kind, payerId: payer.id },
        traceId: ctx.traceId,
      });

      return toSummary(created);
    });
  }

  listPayers(ctx: RequestContext): Promise<PayerOption[]> {
    return this.rls.run(ctx, (tx) => this.repo.listActivePayers(tx));
  }

  async transition(caseId: string, input: TransitionCaseInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const current = await this.repo.findForUpdate(tx, caseId);
      if (!current) throw new NotFoundError('CASE_NOT_FOUND', { caseId });

      // The case's facility, not the request's: ops staff act across hospitals.
      const act = actingIn(ctx, current.facilityId, 'case:transition');

      const caseContext: CaseContext = {
        isReconciled: current.state === 'RECONCILED',
        actorHasPermission: (perm) => act.permissions.has(perm) || act.permissions.has('*'),
      };

      assertTransition(current.state as CaseState, input.toState, caseContext);

      const updated = await this.repo.updateState(tx, caseId, input.toState);

      await this.appendEvent(tx, act, caseId, {
        type: eventTypeFor(input.toState),
        fromState: current.state as CaseState,
        toState: input.toState,
        reason: input.reason,
        payload: {},
      });

      await this.audit.append(tx, act, {
        action: 'TRANSITION',
        resourceType: 'InsuranceCase',
        resourceId: caseId,
        caseId,
        changes: { state: { from: current.state, to: input.toState } },
        reason: input.reason,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'InsuranceCase',
        aggregateId: caseId,
        type: `case.${input.toState.toLowerCase()}`,
        payload: { caseId, from: current.state, to: input.toState, reason: input.reason },
        traceId: ctx.traceId,
      });

      return toSummary(updated);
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

      const dischargePending = rows.filter((r) => r.state === 'DISCHARGE_AUTH_PENDING');
      const breachingDischarge = dischargePending.filter((r) => ageHours(r.openedAt, now) > DISCHARGE_BREACH_AGE_HOURS);
      const dischargeToday = dischargePending.filter((r) => ageHours(r.openedAt, now) <= DISCHARGE_BREACH_AGE_HOURS);

      const newUploads = rows.filter((r) => r.state === 'INTAKE_RECEIVED');
      const needsEligibility = rows.filter((r) => r.state === 'REGISTERED');
      const needsPreauth = rows.filter((r) => r.state === 'ELIGIBILITY_VERIFIED');

      const breachingGroups = [
        toItemGroup('Awaiting payer response, overdue', breachingPayer),
        toItemGroup('Discharge authorization overdue', breachingDischarge),
      ].filter((g) => g.group.count > 0);

      const todayGroups = [
        toItemGroup('New hospital uploads to review', newUploads),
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
      return rows.map(toSummary);
    });
  }

  async getDetail(id: string, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findById(tx, id);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { id });
      return toSummary(found);
    });
  }

  async timeline(id: string, ctx: RequestContext) {
    return this.rls.run(ctx, async (tx) => {
      return this.repo.listEvents(tx, id);
    });
  }
}
