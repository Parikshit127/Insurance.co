import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { ClaimsRepository, ClaimFull } from '../infrastructure/claims.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import { ClaimView, MarkClaimSubmittedInput, RecordClaimDecisionInput } from '@insurance-os/contracts';

function toView(c: ClaimFull): ClaimView {
  return {
    id: c.id,
    claimNumber: c.claimNumber,
    payerClaimNo: c.payerClaimNo,
    state: c.state,
    claimedAmount: c.claimedAmount.toFixed(2),
    approvedAmount: c.approvedAmount ? c.approvedAmount.toFixed(2) : null,
    submittedAt: c.submissions[0] ? c.submissions[0].submittedAt.toISOString() : null,
    decisions: c.responses.map((r) => ({
      decision: r.decision,
      approvedAmount: r.approvedAmount ? r.approvedAmount.toFixed(2) : null,
      deductedAmount: r.deductedAmount ? r.deductedAmount.toFixed(2) : null,
      remarks: r.remarks,
      receivedAt: r.receivedAt.toISOString(),
    })),
  };
}

@Injectable()
export class ClaimsService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: ClaimsRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async view(caseId: string, ctx: RequestContext): Promise<ClaimView | null> {
    return this.rls.run(ctx, async (tx) => {
      const claim = await this.repo.latestForCase(tx, caseId);
      return claim ? toView(claim) : null;
    });
  }

  /** We submitted the claim to the insurer on its portal or by post. Records it and starts the wait. */
  async markSubmitted(caseId: string, input: MarkClaimSubmittedInput, ctx: RequestContext): Promise<ClaimView> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:process');
      if (found.state !== 'DISCHARGED') throw new ConflictError('CASE_NOT_READY_FOR_CLAIM', { state: found.state });

      const claimed = new Decimal(input.claimedAmount);
      if (claimed.lte(0)) throw new ValidationError('CLAIM_AMOUNT_REQUIRED', {});
      if (found.finalBillAmount && claimed.gt(found.finalBillAmount)) {
        throw new ValidationError('CLAIM_EXCEEDS_FINAL_BILL', { claimedAmount: claimed.toFixed(2), finalBillAmount: found.finalBillAmount.toFixed(2) });
      }

      const claim = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId,
        claimNumber: await this.numbering.nextReference(tx, act.facilityId, 'CLM'),
        payerClaimNo: input.payerClaimNo,
        state: 'SUBMITTED',
        claimedAmount: claimed,
        submissions: { create: { facilityId: act.facilityId, channel: 'MANUAL' } },
      });
      await this.casesRepo.update(tx, caseId, { claimedAmount: claimed });
      await this.cases.transitionInTx(tx, act, caseId, 'CLAIM_SUBMITTED', `Claim ${claim.claimNumber} sent to insurer`, 'claim:process');

      await this.audit.append(tx, act, {
        action: 'SUBMIT',
        resourceType: 'Claim',
        resourceId: claim.id,
        caseId,
        changes: { claimNumber: claim.claimNumber, claimedAmount: claimed.toFixed(2), payerClaimNo: input.payerClaimNo ?? null },
      });
      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'Claim',
        aggregateId: claim.id,
        type: 'claim.submitted',
        payload: { caseId, claimNumber: claim.claimNumber, claimedAmount: claimed.toFixed(2) },
        traceId: ctx.traceId,
      });

      return toView(claim);
    });
  }

  /** The insurer's decision on the claim. An approval moves the case on to waiting for the money. */
  async recordDecision(caseId: string, input: RecordClaimDecisionInput, ctx: RequestContext): Promise<ClaimView> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:process');
      if (!['CLAIM_SUBMITTED', 'CLAIM_QUERIED'].includes(found.state)) {
        throw new ConflictError('CLAIM_NOT_AWAITING_DECISION', { state: found.state });
      }
      const claim = await this.repo.latestForCase(tx, caseId);
      if (!claim) throw new ConflictError('CLAIM_NOT_FOUND', { caseId });

      const rejected = input.decision === 'REJECTED';
      const approved = rejected ? new Decimal(0) : new Decimal(input.approvedAmount!);
      if (approved.gt(claim.claimedAmount)) {
        throw new ValidationError('APPROVED_EXCEEDS_CLAIMED', { approvedAmount: approved.toFixed(2), claimedAmount: claim.claimedAmount.toFixed(2) });
      }

      await this.repo.createResponse(tx, {
        facilityId: act.facilityId,
        claimId: claim.id,
        decision: input.decision,
        approvedAmount: approved,
        deductedAmount: claim.claimedAmount.minus(approved),
        remarks: input.remarks,
        recordedById: act.userId,
      });
      const updated = await this.repo.update(tx, claim.id, { state: 'RESPONDED', approvedAmount: approved });
      await this.casesRepo.update(tx, caseId, { approvedAmount: approved });

      const reason = input.remarks ?? `Claim decision: ${input.decision.replace(/_/g, ' ').toLowerCase()}`;
      if (rejected) {
        await this.cases.transitionInTx(tx, act, caseId, 'CLAIM_DENIED', reason, 'claim:process');
      } else {
        await this.cases.transitionInTx(tx, act, caseId, 'CLAIM_APPROVED', reason, 'claim:process');
        await this.cases.transitionInTx(tx, act, caseId, 'PAYMENT_PENDING', 'Awaiting payment from insurer', 'claim:process');
      }

      await this.audit.append(tx, act, {
        action: 'RECORD_RESPONSE',
        resourceType: 'Claim',
        resourceId: claim.id,
        caseId,
        changes: { decision: input.decision, approvedAmount: approved.toFixed(2) },
        reason: input.remarks,
      });
      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'Claim',
        aggregateId: claim.id,
        type: 'claim.responded',
        payload: { caseId, decision: input.decision, approvedAmount: approved.toFixed(2) },
        traceId: ctx.traceId,
      });

      return toView(updated);
    });
  }
}
