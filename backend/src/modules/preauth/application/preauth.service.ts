import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { PreauthRepository, PreAuthWithItems, PreAuthFull } from '../infrastructure/preauth.repository';
import { PatientsRepository } from '../../patients/infrastructure/patients.repository';
import { buildCostLines } from '../domain/cost-estimate';
import { CaseState, PATH_TO_PREAUTH_SUBMITTED } from '../../cases/domain';
import { CasesService } from '../../cases/application/cases.service';
import { checkPreAuthCompleteness } from '../domain/completeness';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { AuditService } from '../../audit/application/audit.service';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import {
  SubmitPreAuthInput,
  PreAuthSummary,
  PreAuthDetail,
  PreAuthFormInput,
  MarkPreAuthSubmittedInput,
  RecordPreAuthResponseInput,
  CaseSummary,
} from '@insurance-os/contracts';
import { toCaseSummary } from '../../cases/application/cases.service';

const dateOnly = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const asDate = (d?: string): Date | null => (d ? new Date(`${d}T00:00:00.000Z`) : null);

function toSummary(row: PreAuthWithItems | PreAuthFull): PreAuthSummary {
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

function toDetail(row: PreAuthFull): PreAuthDetail {
  const f = row.form;
  return {
    ...toSummary(row),
    createdAt: row.createdAt.toISOString(),
    form: f && {
      doctorName: f.doctorName, doctorRegistrationNo: f.doctorRegistrationNo, doctorContact: f.doctorContact,
      presentingComplaints: f.presentingComplaints, clinicalFindings: f.clinicalFindings,
      ailmentDurationDays: f.ailmentDurationDays, firstConsultationDate: dateOnly(f.firstConsultationDate),
      pastHistory: f.pastHistory, provisionalDiagnosis: f.provisionalDiagnosis, icd10Code: f.icd10Code,
      lineOfTreatment: f.lineOfTreatment, treatmentDetails: f.treatmentDetails, surgeryName: f.surgeryName,
      icd10PcsCode: f.icd10PcsCode,
      isInjury: f.isInjury, injuryCause: f.injuryCause, injuryDate: dateOnly(f.injuryDate),
      isRoadAccident: f.isRoadAccident, reportedToPolice: f.reportedToPolice, firNumber: f.firNumber,
      substanceInvolved: f.substanceInvolved,
      isMaternity: f.isMaternity, gravida: f.gravida, para: f.para, living: f.living, abortion: f.abortion,
      expectedDeliveryDate: dateOnly(f.expectedDeliveryDate),
      admissionAt: f.admissionAt.toISOString(), admissionType: f.admissionType, ipNumber: f.ipNumber,
      chronicConditions: f.chronicConditions, expectedStayDays: f.expectedStayDays, icuDays: f.icuDays,
      roomType: f.roomType,
      patientDeclarationSigned: f.patientDeclarationSigned, doctorDeclarationSigned: f.doctorDeclarationSigned,
    },
    items: row.items.map((i) => ({
      code: i.code,
      description: i.description,
      quantity: i.quantity.toString(),
      unitRate: i.unitRate ? i.unitRate.toFixed(2) : null,
      amount: i.amount.toFixed(2),
    })),
    responses: row.responses.map((r) => ({
      id: r.id,
      decision: r.decision,
      approvedAmount: r.approvedAmount ? r.approvedAmount.toFixed(2) : null,
      remarks: r.remarks,
      receivedAt: r.receivedAt.toISOString(),
    })),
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
    private readonly patients: PatientsRepository,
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

  /**
   * The hospital desk fills the request form on the portal for a registered
   * patient. One transaction opens the case, stores the form and its cost
   * lines as a DRAFT pre-auth, and puts it in our queue. It is a draft because
   * nothing has gone to the insurer yet — submitting it is ours to do.
   */
  async requestFromHospital(patientId: string, input: PreAuthFormInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const member = await this.patients.findMember(tx, input.insuranceId);
      if (!member || member.patientId !== patientId) {
        throw new NotFoundError('PATIENT_INSURANCE_NOT_FOUND', { patientId, insuranceId: input.insuranceId });
      }
      const act = actingIn(ctx, member.facilityId, 'preauth:request');

      const { lines, total } = buildCostLines(input.costs, input.expectedStayDays);
      if (total.lte(0)) throw new ValidationError('PREAUTH_ESTIMATE_EMPTY', { reason: 'Enter the expected cost of treatment' });

      const opened = await this.cases.openCase(tx, act, {
        kind: 'PREAUTH',
        mode: 'CASHLESS',
        patientId,
        payerId: member.policy.payerId,
        policyId: member.policyId,
        memberId: member.id,
        estimatedAmount: total,
      });

      const referenceNo = await this.numbering.nextReference(tx, act.facilityId, 'PA');
      const row = await this.repo.create(tx, {
        facilityId: act.facilityId,
        caseId: opened.id,
        referenceNo,
        state: 'DRAFT',
        requestedAmount: total,
        items: {
          create: lines.map((l) => ({
            facilityId: act.facilityId,
            code: l.code,
            description: l.description,
            quantity: l.quantity,
            unitRate: l.unitRate,
            amount: l.amount,
          })),
        },
        form: {
          create: {
            facilityId: act.facilityId,
            doctorName: input.doctorName,
            doctorRegistrationNo: input.doctorRegistrationNo,
            doctorContact: input.doctorContact,
            presentingComplaints: input.presentingComplaints,
            clinicalFindings: input.clinicalFindings,
            ailmentDurationDays: input.ailmentDurationDays,
            firstConsultationDate: asDate(input.firstConsultationDate),
            pastHistory: input.pastHistory,
            provisionalDiagnosis: input.provisionalDiagnosis,
            icd10Code: input.icd10Code,
            lineOfTreatment: input.lineOfTreatment,
            treatmentDetails: input.treatmentDetails,
            surgeryName: input.surgeryName,
            icd10PcsCode: input.icd10PcsCode,
            isInjury: input.isInjury,
            injuryCause: input.injuryCause,
            injuryDate: asDate(input.injuryDate),
            isRoadAccident: input.isRoadAccident,
            reportedToPolice: input.reportedToPolice,
            firNumber: input.firNumber,
            substanceInvolved: input.substanceInvolved,
            isMaternity: input.isMaternity,
            gravida: input.gravida,
            para: input.para,
            living: input.living,
            abortion: input.abortion,
            expectedDeliveryDate: asDate(input.expectedDeliveryDate),
            admissionAt: new Date(input.admissionAt),
            admissionType: input.admissionType,
            ipNumber: input.ipNumber,
            chronicConditions: input.chronicConditions,
            expectedStayDays: input.expectedStayDays,
            icuDays: input.icuDays,
            roomType: input.roomType,
            patientDeclarationSigned: input.patientDeclarationSigned,
            doctorDeclarationSigned: input.doctorDeclarationSigned,
            createdById: act.userId,
          },
        },
      });

      await this.audit.append(tx, act, {
        action: 'CREATE',
        resourceType: 'PreAuthorization',
        resourceId: row.id,
        caseId: opened.id,
        changes: { referenceNo, requestedAmount: total.toFixed(2), diagnosis: input.provisionalDiagnosis },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PreAuthorization',
        aggregateId: row.id,
        type: 'preauth.requested',
        payload: { caseId: opened.id, referenceNo, requestedAmount: total.toFixed(2) },
        traceId: ctx.traceId,
      });

      return toCaseSummary(opened);
    });
  }

  async detail(caseId: string, ctx: RequestContext): Promise<PreAuthDetail[]> {
    return this.rls.run(ctx, async (tx) => (await this.repo.listDetailForCase(tx, caseId)).map(toDetail));
  }

  private async loadForCase(tx: Parameters<Parameters<RlsContext['run']>[1]>[0], caseId: string, preAuthId: string) {
    const row = await this.repo.findFull(tx, preAuthId);
    if (!row || row.caseId !== caseId) throw new NotFoundError('PREAUTH_NOT_FOUND', { caseId, preAuthId });
    return row;
  }

  /** We sent the hospital's draft to the insurer. Records when and how, and moves the case with it. */
  async markSubmitted(caseId: string, preAuthId: string, input: MarkPreAuthSubmittedInput, ctx: RequestContext): Promise<PreAuthDetail> {
    return this.rls.run(ctx, async (tx) => {
      const row = await this.loadForCase(tx, caseId, preAuthId);
      const act = actingIn(ctx, row.facilityId, 'preauth:submit');
      if (row.state !== 'DRAFT') throw new ConflictError('PREAUTH_ALREADY_SUBMITTED', { state: row.state });

      const found = await this.repo.findCase(tx, caseId);
      const path = PATH_TO_PREAUTH_SUBMITTED[found!.state as CaseState];
      if (!path) throw new ConflictError('CASE_NOT_AT_PREAUTH_STAGE', { state: found!.state });

      const updated = await this.repo.update(tx, preAuthId, {
        state: 'SUBMITTED',
        channel: input.channel,
        payerReferenceNo: input.payerReferenceNo,
        submittedAt: new Date(),
        submittedById: act.userId,
      });

      for (const to of path) {
        await this.cases.transitionInTx(tx, act, caseId, to, 'Pre-authorization sent to insurer', 'preauth:submit');
      }

      await this.audit.append(tx, act, {
        action: 'SUBMIT',
        resourceType: 'PreAuthorization',
        resourceId: preAuthId,
        caseId,
        changes: { channel: input.channel, payerReferenceNo: input.payerReferenceNo ?? null },
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PreAuthorization',
        aggregateId: preAuthId,
        type: 'preauth.submitted',
        payload: { caseId, referenceNo: row.referenceNo, requestedAmount: row.requestedAmount.toFixed(2) },
        traceId: ctx.traceId,
      });

      return toDetail(updated);
    });
  }

  /** The insurer's decision, as we received it. Sets the approved amount on the case and moves it. */
  async recordResponse(caseId: string, preAuthId: string, input: RecordPreAuthResponseInput, ctx: RequestContext): Promise<PreAuthDetail> {
    return this.rls.run(ctx, async (tx) => {
      const row = await this.loadForCase(tx, caseId, preAuthId);
      const act = actingIn(ctx, row.facilityId, 'preauth:record_response');
      if (!['SUBMITTED', 'ACKNOWLEDGED'].includes(row.state)) {
        throw new ConflictError('PREAUTH_NOT_AWAITING_DECISION', { state: row.state });
      }

      const approved = input.decision === 'REJECTED' ? null : new Decimal(input.approvedAmount!);
      if (approved && approved.gt(row.requestedAmount)) {
        throw new ValidationError('APPROVED_EXCEEDS_REQUESTED', {
          approvedAmount: approved.toFixed(2),
          requestedAmount: row.requestedAmount.toFixed(2),
        });
      }

      await this.repo.createResponse(tx, {
        facilityId: act.facilityId,
        preAuthId,
        decision: input.decision,
        approvedAmount: approved,
        channel: row.channel,
        remarks: input.remarks,
        recordedById: act.userId,
      });
      const updated = await this.repo.update(tx, preAuthId, {
        state: 'RESPONDED',
        payerReferenceNo: input.payerReferenceNo ?? row.payerReferenceNo,
      });

      const found = await this.repo.findCase(tx, caseId);
      if (found!.state === 'PREAUTH_QUERIED') {
        await this.cases.transitionInTx(tx, act, caseId, 'PREAUTH_SUBMITTED', 'Query answered', 'preauth:record_response');
      }
      await this.cases.transitionInTx(
        tx, act, caseId,
        input.decision === 'REJECTED' ? 'PREAUTH_REJECTED' : 'PREAUTH_APPROVED',
        input.remarks ?? `Insurer decision: ${input.decision.replace(/_/g, ' ').toLowerCase()}`,
        'preauth:record_response',
      );
      await this.repo.setCaseApprovedAmount(tx, caseId, approved);

      await this.audit.append(tx, act, {
        action: 'RECORD_RESPONSE',
        resourceType: 'PreAuthorization',
        resourceId: preAuthId,
        caseId,
        changes: { decision: input.decision, approvedAmount: approved ? approved.toFixed(2) : null },
        reason: input.remarks,
      });

      await this.outbox.emit(tx, {
        facilityId: act.facilityId,
        aggregateType: 'PreAuthorization',
        aggregateId: preAuthId,
        type: 'preauth.responded',
        payload: { caseId, decision: input.decision, approvedAmount: approved ? approved.toFixed(2) : null },
        traceId: ctx.traceId,
      });

      return toDetail(updated);
    });
  }
}
