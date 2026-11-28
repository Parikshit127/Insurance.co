import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService, toCaseSummary } from '../../cases/application/cases.service';
import { CasesRepository } from '../../cases/infrastructure/cases.repository';
import { CaseState, PATH_ON_DISCHARGE_PAPERS } from '../../cases/domain';
import { DischargeRepository } from '../infrastructure/discharge.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import {
  ClaimRequestInput,
  CaseSummary,
  CLAIM_REQUIRED_DOCUMENTS,
  DischargeView,
  RecordFinalAuthorisationInput,
} from '@insurance-os/contracts';

@Injectable()
export class DischargeService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: DischargeRepository,
    private readonly casesRepo: CasesRepository,
    private readonly cases: CasesService,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /**
   * The hospital sends the discharge summary and final bill. With an approved
   * pre-auth this is the request for the insurer's final approval, and the
   * case waits for it; without one the case goes straight to claim.
   *
   * Refused unless both documents are actually on the case — we are never
   * asked to get a final approval, or build a claim, out of nothing.
   */
  async receivePapers(caseId: string, input: ClaimRequestInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:request');

      if (found.claimRequestedAt) throw new ConflictError('DISCHARGE_PAPERS_ALREADY_SENT', { caseId });
      const path = PATH_ON_DISCHARGE_PAPERS[found.state as CaseState];
      if (!path) throw new ConflictError('CASE_NOT_READY_FOR_DISCHARGE', { state: found.state });

      const present = await this.repo.presentDocumentTypes(tx, caseId, [...CLAIM_REQUIRED_DOCUMENTS]);
      const missing = CLAIM_REQUIRED_DOCUMENTS.filter((t) => !present.includes(t));
      if (missing.length > 0) throw new ValidationError('DISCHARGE_DOCUMENTS_MISSING', { missing });

      const finalBill = new Decimal(input.finalBillAmount);
      const now = new Date();
      await this.casesRepo.update(tx, caseId, {
        claimRequestedAt: now,
        dischargedOn: new Date(`${input.dischargedOn}T00:00:00.000Z`),
        finalBillAmount: finalBill,
      });

      const needsFinalApproval = path.includes('DISCHARGE_AUTH_PENDING') || found.state === 'DISCHARGE_AUTH_PENDING';
      if (needsFinalApproval) {
        await this.repo.create(tx, {
          facilityId: act.facilityId,
          caseId,
          referenceNo: await this.numbering.nextReference(tx, act.facilityId, 'DR'),
          state: 'SUBMITTED',
          finalBillAmount: finalBill,
          submittedAt: now,
        });
      }

      await this.cases.appendEvent(tx, act, caseId, {
        type: 'DISCHARGE_PAPERS_RECEIVED',
        reason: input.note,
        payload: { dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount },
      });
      let updated = await this.casesRepo.findById(tx, caseId);
      for (const to of path) {
        updated = await this.cases.transitionInTx(tx, act, caseId, to, 'Hospital sent the discharge papers', 'claim:request');
      }

      await this.audit.append(tx, act, {
        action: 'RECEIVE_DISCHARGE_PAPERS',
        resourceType: 'InsuranceCase',
        resourceId: caseId,
        caseId,
        changes: { dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount, needsFinalApproval },
        reason: input.note,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'InsuranceCase',
        aggregateId: caseId,
        type: 'discharge.papers_received',
        payload: { caseId, dischargedOn: input.dischargedOn, finalBillAmount: input.finalBillAmount, needsFinalApproval },
        traceId: ctx.traceId,
      });

      return toCaseSummary(updated!);
    });
  }

  /**
   * The insurer's final approval, as we received it. What it will not pay is
   * the patient's to settle before leaving, so that figure is computed here
   * from the final bill rather than typed in.
   */
  async recordFinalAuthorisation(caseId: string, input: RecordFinalAuthorisationInput, ctx: RequestContext): Promise<DischargeView> {
    await this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findForUpdate(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const act = actingIn(ctx, found.facilityId, 'claim:process');
      if (found.state !== 'DISCHARGE_AUTH_PENDING') throw new ConflictError('CASE_NOT_AWAITING_FINAL_APPROVAL', { state: found.state });

      const request = await this.repo.latestForCase(tx, caseId);
      if (!request) throw new ConflictError('DISCHARGE_REQUEST_NOT_FOUND', { caseId });

      const finalBill = request.finalBillAmount ?? new Decimal(0);
      const authorised = input.decision === 'REJECTED' ? new Decimal(0) : new Decimal(input.authorisedAmount!);
      if (authorised.gt(finalBill)) {
        throw new ValidationError('AUTHORISED_EXCEEDS_FINAL_BILL', { authorisedAmount: authorised.toFixed(2), finalBillAmount: finalBill.toFixed(2) });
      }
      const patientPayable = finalBill.minus(authorised);

      await this.repo.createFinalAuthorisation(tx, {
        facilityId: act.facilityId,
        dischargeRequestId: request.id,
        decision: input.decision,
        authorisedAmount: authorised,
        patientPayable,
        remarks: input.remarks,
        recordedById: act.userId,
      });
      await this.repo.setState(tx, request.id, 'RESPONDED');
      await this.casesRepo.update(tx, caseId, { approvedAmount: authorised, patientLiability: patientPayable });

      await this.cases.transitionInTx(
        tx, act, caseId, 'DISCHARGED',
        input.remarks ?? `Final approval: ${input.decision.replace(/_/g, ' ').toLowerCase()}`,
        'claim:process',
      );

      await this.audit.append(tx, act, {
        action: 'RECORD_FINAL_AUTHORISATION',
        resourceType: 'DischargeRequest',
        resourceId: request.id,
        caseId,
        changes: { decision: input.decision, authorisedAmount: authorised.toFixed(2), patientPayable: patientPayable.toFixed(2) },
        reason: input.remarks,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'DischargeRequest',
        aggregateId: request.id,
        type: 'discharge.final_authorised',
        payload: { caseId, decision: input.decision, authorisedAmount: authorised.toFixed(2), patientPayable: patientPayable.toFixed(2) },
        traceId: ctx.traceId,
      });
    });

    return this.view(caseId, ctx);
  }

  async view(caseId: string, ctx: RequestContext): Promise<DischargeView> {
    return this.rls.run(ctx, async (tx) => {
      const found = await this.casesRepo.findById(tx, caseId);
      if (!found) throw new NotFoundError('CASE_NOT_FOUND', { caseId });
      const request = await this.repo.latestForCase(tx, caseId);
      const auth = request?.finalAuths[0];

      return {
        requestedAt: found.claimRequestedAt ? found.claimRequestedAt.toISOString() : null,
        dischargedOn: found.dischargedOn ? found.dischargedOn.toISOString().slice(0, 10) : null,
        finalBillAmount: found.finalBillAmount ? found.finalBillAmount.toFixed(2) : null,
        needsFinalApproval: !!request,
        finalAuthorisation: auth
          ? {
              decision: auth.decision,
              authorisedAmount: auth.authorisedAmount ? auth.authorisedAmount.toFixed(2) : null,
              patientPayable: auth.patientPayable ? auth.patientPayable.toFixed(2) : null,
              remarks: auth.remarks,
              receivedAt: auth.receivedAt.toISOString(),
            }
          : null,
      };
    });
  }
}
