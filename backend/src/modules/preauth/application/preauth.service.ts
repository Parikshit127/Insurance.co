import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { PreauthRepository, PreAuthWithItems } from '../infrastructure/preauth.repository';
import { CasesService } from '../../cases/application/cases.service';
import { checkPreAuthCompleteness } from '../domain/completeness';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { AuditService } from '../../audit/application/audit.service';
import { NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import { SubmitPreAuthInput, PreAuthSummary } from '@insurance-os/contracts';

function toSummary(row: PreAuthWithItems): PreAuthSummary {
  const latest = row.responses[0];
  return {
    id: row.id,
    referenceNo: row.referenceNo,
    payerReferenceNo: row.payerReferenceNo,
    state: row.state,
    channel: row.channel,
    requestedAmount: row.requestedAmount.toString(),
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    acknowledgedAt: row.acknowledgedAt ? row.acknowledgedAt.toISOString() : null,
    latestDecision: latest ? latest.decision : null,
    approvedAmount: latest?.approvedAmount ? latest.approvedAmount.toString() : null,
  };
}

@Injectable()
export class PreauthService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: PreauthRepository,
    private readonly outbox: OutboxService,
    private readonly cases: CasesService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
  ) {}

  async submit(caseId: string, input: SubmitPreAuthInput, ctx: RequestContext): Promise<PreAuthSummary> {
    const failure = checkPreAuthCompleteness(input);
    if (failure) throw new ValidationError('PREAUTH_INCOMPLETE', { reason: failure });

    const created = await this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findCase(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });

      const act = actingIn(ctx, found.facilityId, 'preauth:submit');
      const referenceNo = await this.numbering.nextReference(tx, act.facilityId, 'PA');

      const row = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId,
        referenceNo,
        state: 'SUBMITTED',
        channel: input.channel ?? 'MANUAL',
        requestedAmount: new Decimal(input.requestedAmount),
        submittedAt: new Date(),
        submittedById: ctx.userId,
        items: {
          create: input.items.map((item) => ({
            facilityId: act.facilityId,
            code: item.code,
            description: item.description,
            quantity: new Decimal(item.quantity),
            unitRate: item.unitRate ? new Decimal(item.unitRate) : null,
            amount: new Decimal(item.amount),
          })),
        },
      });

      await this.audit.append(tx, act, {
        action: 'SUBMIT',
        resourceType: 'PreAuthorization',
        resourceId: row.id,
        caseId,
        changes: { referenceNo, requestedAmount: input.requestedAmount, channel: row.channel },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PreAuthorization',
        aggregateId: row.id,
        type: 'preauth.submitted',
        payload: { caseId, referenceNo, requestedAmount: input.requestedAmount },
        traceId: ctx.traceId,
      });

      return { row, caseState: found.state };
    });

    // Two transactions, not one — see EligibilityService.record for why.
    // A case can reach PREAUTH_SUBMITTED directly from REGISTERED (cashless
    // submission with no separate manual eligibility step) by walking through
    // ELIGIBILITY_VERIFIED first — the state machine has no REGISTERED ->
    // PREAUTH_SUBMITTED edge, and shouldn't: eligibility is a real precondition.
    if (created.caseState === 'REGISTERED') {
      await this.cases.transition(caseId, { toState: 'ELIGIBILITY_VERIFIED', reason: 'Pre-authorization submitted' }, ctx);
    }
    if (created.caseState === 'REGISTERED' || created.caseState === 'ELIGIBILITY_VERIFIED') {
      await this.cases.transition(caseId, { toState: 'PREAUTH_SUBMITTED', reason: 'Pre-authorization submitted' }, ctx);
    }

    return toSummary(created.row);
  }

  async list(caseId: string, ctx: RequestContext): Promise<PreAuthSummary[]> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.listForCase(tx, caseId);
      return rows.map(toSummary);
    });
  }
}
