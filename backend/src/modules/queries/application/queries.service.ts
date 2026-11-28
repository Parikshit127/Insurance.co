import { Injectable } from '@nestjs/common';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { CaseState, stageOf } from '../../cases/domain';
import { QueriesRepository, QueryWithResponses } from '../infrastructure/queries.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError } from '../../../common/errors/domain.error';
import { RaiseQueryInput, RespondToQueryInput, QueryDetail } from '@insurance-os/contracts';

function toDetail(q: QueryWithResponses): QueryDetail {
  return {
    id: q.id,
    caseId: q.caseId,
    queryNumber: q.queryNumber,
    stage: q.stage as QueryDetail['stage'],
    category: q.category,
    state: q.state,
    askText: q.askText,
    receivedAt: q.receivedAt.toISOString(),
    dueAt: q.dueAt ? q.dueAt.toISOString() : null,
    channel: q.channel,
    fromPayer: q.fromPayer,
    closedAt: q.closedAt ? q.closedAt.toISOString() : null,
    responses: q.responses.map((r) => ({
      id: r.id,
      bodyText: r.bodyText,
      documentIds: r.documentIds,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/** While the insurer is waiting on an answer, the case sits in the queried state of its stage. */
const QUERIED_STATE: Partial<Record<CaseState, CaseState>> = {
  PREAUTH_SUBMITTED: 'PREAUTH_QUERIED',
  CLAIM_SUBMITTED: 'CLAIM_QUERIED',
};
const RESUMED_STATE: Partial<Record<CaseState, CaseState>> = {
  PREAUTH_QUERIED: 'PREAUTH_SUBMITTED',
  CLAIM_QUERIED: 'CLAIM_SUBMITTED',
};

@Injectable()
export class QueriesService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: QueriesRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * A question on a case that the hospital has to answer — either relayed from
   * the insurer, or something our own team needs before it can submit. It is
   * a tracked object with an owner and a deadline, not a phone call.
   */
  async raise(caseId: string, input: RaiseQueryInput, ctx: RequestContext): Promise<QueryDetail> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findById(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'query:raise');
      const state = found.state as CaseState;

      const now = new Date();
      const created = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId,
        queryNumber: await this.numbering.nextReference(tx, act.facilityId, 'QRY'),
        stage: stageOf(state) === 'CLAIM_IN_PROGRESS' ? 'CLAIM' : 'PREAUTH',
        category: input.category,
        askText: input.askText,
        fromPayer: input.fromPayer,
        raisedById: act.userId,
        receivedAt: now,
        dueAt: new Date(now.getTime() + input.dueInHours * 3_600_000),
      });

      const queried = input.fromPayer ? QUERIED_STATE[state] : undefined;
      if (queried) {
        await this.cases.transitionInTx(tx, act, caseId, queried, `Insurer query ${created.queryNumber}`, 'query:raise');
      } else {
        await this.cases.appendEvent(tx, act, caseId, {
          type: 'QUERY_RECEIVED',
          payload: { queryId: created.id, queryNumber: created.queryNumber, fromPayer: input.fromPayer },
        });
      }

      await this.audit.append(tx, act, {
        action: 'CREATE',
        resourceType: 'PayerQuery',
        resourceId: created.id,
        caseId,
        changes: { queryNumber: created.queryNumber, category: input.category, fromPayer: input.fromPayer },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PayerQuery',
        aggregateId: created.id,
        type: 'query.raised',
        payload: { caseId, queryId: created.id, category: input.category, dueAt: created.dueAt?.toISOString() },
        traceId: ctx.traceId,
      });

      return toDetail(created);
    });
  }

  async listForCase(caseId: string, ctx: RequestContext): Promise<QueryDetail[]> {
    return this.rls.run(ctx, async (tx) => (await this.repo.listForCase(tx, caseId)).map(toDetail));
  }

  /** The hospital's answer. The query stays open on our side until we close it. */
  async respond(queryId: string, input: RespondToQueryInput, ctx: RequestContext): Promise<QueryDetail> {
    return this.rls.run(ctx, async (tx) => {
      const query = await this.repo.findById(tx, queryId);
      if (!query) throw new NotFoundError('QUERY_NOT_FOUND', { queryId });
      const act = actingIn(ctx, query.facilityId, 'query:respond');
      if (['CLOSED', 'EXPIRED'].includes(query.state)) throw new ConflictError('QUERY_ALREADY_CLOSED', { state: query.state });

      await this.repo.createResponse(tx, {
        facilityId: act.facilityId,
        queryId,
        bodyText: input.bodyText,
        documentIds: input.documentIds,
        draftedById: act.userId,
        sentAt: new Date(),
      });
      const updated = await this.repo.update(tx, queryId, { state: 'RESPONDED' });

      await this.cases.appendEvent(tx, act, query.caseId, {
        type: 'QUERY_ANSWERED',
        payload: { queryId, queryNumber: query.queryNumber, documents: input.documentIds.length },
      });

      await this.audit.append(tx, act, {
        action: 'RESPOND',
        resourceType: 'PayerQuery',
        resourceId: queryId,
        caseId: query.caseId,
        changes: { documentIds: input.documentIds },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PayerQuery',
        aggregateId: queryId,
        type: 'query.responded',
        payload: { caseId: query.caseId, queryId },
        traceId: ctx.traceId,
      });

      return toDetail(updated);
    });
  }

  /** We are satisfied (or the insurer is). If it was the last insurer query, the case resumes. */
  async close(queryId: string, ctx: RequestContext): Promise<QueryDetail> {
    return this.rls.run(ctx, async (tx) => {
      const query = await this.repo.findById(tx, queryId);
      if (!query) throw new NotFoundError('QUERY_NOT_FOUND', { queryId });
      const act = actingIn(ctx, query.facilityId, 'query:raise');
      if (query.state === 'CLOSED') return toDetail(query);

      const updated = await this.repo.update(tx, queryId, { state: 'CLOSED', closedAt: new Date() });

      const found = await this.casesRepo.findById(tx, query.caseId);
      const resumed = found ? RESUMED_STATE[found.state as CaseState] : undefined;
      if (query.fromPayer && resumed && (await this.repo.countUnclosedFromPayer(tx, query.caseId)) === 0) {
        await this.cases.transitionInTx(tx, act, query.caseId, resumed, `Query ${query.queryNumber} answered`, 'query:raise');
      } else {
        await this.cases.appendEvent(tx, act, query.caseId, {
          type: 'QUERY_CLOSED',
          payload: { queryId, queryNumber: query.queryNumber },
        });
      }

      await this.audit.append(tx, act, {
        action: 'CLOSE',
        resourceType: 'PayerQuery',
        resourceId: queryId,
        caseId: query.caseId,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PayerQuery',
        aggregateId: queryId,
        type: 'query.closed',
        payload: { caseId: query.caseId, queryId },
        traceId: ctx.traceId,
      });

      return toDetail(updated);
    });
  }
}
