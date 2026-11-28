import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService, toCaseSummary } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { CaseState, CLAIM_REQUESTABLE_STATES } from '../../cases/domain';
import { ClaimsRepository } from '../infrastructure/claims.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import { ClaimRequestInput, CaseSummary, CLAIM_REQUIRED_DOCUMENTS } from '@insurance-os/contracts';

@Injectable()
export class ClaimsService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: ClaimsRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * The hospital says the patient is discharged and the papers are uploaded.
   * This does not submit a claim — it hands the case to us to build one — but
   * it is refused unless the discharge summary and final bill are actually on
   * the case, so we are never asked to build a claim out of nothing.
   */
  async requestFromHospital(caseId: string, input: ClaimRequestInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:request');

      if (found.claimRequestedAt) throw new ConflictError('CLAIM_ALREADY_REQUESTED', { caseId });
      if (!CLAIM_REQUESTABLE_STATES.includes(found.state as CaseState)) {
        throw new ConflictError('CASE_NOT_READY_FOR_CLAIM', { state: found.state });
      }

      const present = await this.repo.presentDocumentTypes(tx, caseId, [...CLAIM_REQUIRED_DOCUMENTS]);
      const missing = CLAIM_REQUIRED_DOCUMENTS.filter((t) => !present.includes(t));
      if (missing.length > 0) throw new ValidationError('CLAIM_DOCUMENTS_MISSING', { missing });

      const updated = await this.casesRepo.update(tx, caseId, {
        claimRequestedAt: new Date(),
        dischargedOn: new Date(`${input.dischargedOn}T00:00:00.000Z`),
        finalBillAmount: new Decimal(input.finalBillAmount),
      });

      await this.cases.appendEvent(tx, act, caseId, {
        type: 'CLAIM_REQUESTED',
        reason: input.note,
        payload: { dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount },
      });

      await this.audit.append(tx, act, {
        action: 'REQUEST_CLAIM',
        resourceType: 'InsuranceCase',
        resourceId: caseId,
        caseId,
        changes: { dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount },
        reason: input.note,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'InsuranceCase',
        aggregateId: caseId,
        type: 'claim.requested',
        payload: { caseId, dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount },
        traceId: ctx.traceId,
      });

      return toCaseSummary(updated);
    });
  }
}
