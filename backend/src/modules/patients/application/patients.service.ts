import { Injectable } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { RlsContext } from '../../../infrastructure/postgres/rls-context';
import { NumberingService } from '../../../infrastructure/postgres/numbering.service';
import { OutboxService } from '../../../infrastructure/queue/outbox.service';
import { AuditService } from '../../audit/application/audit.service';
import { CasesService, toCaseSummary } from '../../cases/application/cases.service';
import { PatientsRepository, PatientWithInsurance, MemberWithPolicy } from '../infrastructure/patients.repository';
import { RequestContext, actingIn } from '../../../common/types/request-context';
import { ConflictError, NotFoundError, ValidationError } from '../../../common/errors/domain.error';
import {
  RegisterPatientInput,
  PatientProfile,
  PatientListItem,
  PatientInsurance,
  OpenClaimCaseInput,
  CaseSummary,
} from '@insurance-os/contracts';

/** A @db.Date comes back as midnight UTC; the calendar date is its ISO prefix. */
const dateOnly = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);

export function toInsurance(m: MemberWithPolicy): PatientInsurance {
  return {
    id: m.id,
    payer: m.policy.payer,
    policyNumber: m.policy.policyNumber,
    memberId: m.memberId,
    holderName: m.policy.holderName,
    relationship: m.relationship,
    employeeId: m.employeeId,
    corporateName: m.policy.corporateName,
    sumInsured: m.policy.sumInsured ? m.policy.sumInsured.toFixed(2) : null,
  };
}

@Injectable()
export class PatientsService {
  constructor(
    private readonly rls: RlsContext,
    private readonly repo: PatientsRepository,
    private readonly numbering: NumberingService,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly cases: CasesService,
  ) {}

  /** The desk registers a patient once, with their insurance; every later request starts from this profile. */
  async register(input: RegisterPatientInput, ctx: RequestContext): Promise<PatientProfile> {
    const patientId = await this.rls.run(ctx, async (tx) => {
      const payer = await this.repo.findActivePayer(tx, input.insurance.payerId);
      if (!payer) throw new ValidationError('PAYER_NOT_FOUND', { payerId: input.insurance.payerId });

      if (input.uhid && (await this.repo.findByUhid(tx, ctx.facilityId, input.uhid))) {
        throw new ConflictError('PATIENT_UHID_TAKEN', { uhid: input.uhid });
      }
      const uhid = input.uhid ?? (await this.numbering.nextReference(tx, ctx.facilityId, 'UHID'));

      const patient = await this.repo.create(tx, {
        facilityId: ctx.facilityId,
        uhid,
        fullName: input.fullName,
        gender: input.gender,
        dateOfBirth: input.dateOfBirth ? new Date(`${input.dateOfBirth}T00:00:00.000Z`) : null,
        phone: input.phone,
        email: input.email,
        address: input.address ? { text: input.address } : undefined,
        registeredById: ctx.userId,
      });

      const policy = await this.repo.createPolicy(tx, {
        facilityId: ctx.facilityId,
        payerId: payer.id,
        policyNumber: input.insurance.policyNumber,
        holderName: input.insurance.holderName ?? (input.insurance.relationship === 'SELF' ? input.fullName : null),
        corporateName: input.insurance.corporateName,
        sumInsured: input.insurance.sumInsured ? new Decimal(input.insurance.sumInsured) : null,
      });

      await this.repo.createMember(tx, {
        facilityId: ctx.facilityId,
        policyId: policy.id,
        patientId: patient.id,
        memberId: input.insurance.memberId,
        employeeId: input.insurance.employeeId,
        relationship: input.insurance.relationship,
      });

      await this.audit.append(tx, ctx, {
        action: 'CREATE',
        resourceType: 'Patient',
        resourceId: patient.id,
        changes: { uhid, payerId: payer.id, policyNumber: input.insurance.policyNumber },
      });

      await this.outbox.emit(tx, {
        facilityId: ctx.facilityId,
        aggregateType: 'Patient',
        aggregateId: patient.id,
        type: 'patient.registered',
        payload: { patientId: patient.id, uhid },
        traceId: ctx.traceId,
      });

      return patient.id;
    });

    return this.profile(patientId, ctx);
  }

  /**
   * A claim for a registered patient with no pre-auth on record — a
   * reimbursement, or a stay the hospital handled before we were involved.
   * Opens the case; the discharge papers and bill follow against it.
   */
  async openClaimCase(patientId: string, input: OpenClaimCaseInput, ctx: RequestContext): Promise<CaseSummary> {
    return this.rls.run(ctx, async (tx) => {
      const member = await this.repo.findMember(tx, input.insuranceId);
      if (!member || member.patientId !== patientId) {
        throw new NotFoundError('PATIENT_INSURANCE_NOT_FOUND', { patientId, insuranceId: input.insuranceId });
      }
      const act = actingIn(ctx, member.facilityId, 'claim:request');
      const opened = await this.cases.openCase(tx, act, {
        kind: 'CLAIM',
        mode: input.mode,
        patientId,
        payerId: member.policy.payerId,
        policyId: member.policyId,
        memberId: member.id,
      });
      return toCaseSummary(opened);
    });
  }

  async list(search: string | undefined, ctx: RequestContext): Promise<PatientListItem[]> {
    return this.rls.run(ctx, async (tx) => {
      const rows = await this.repo.list(tx, search);
      return rows.map((p) => ({
        id: p.id,
        uhid: p.uhid,
        fullName: p.fullName,
        gender: p.gender,
        dateOfBirth: dateOnly(p.dateOfBirth),
        phone: p.phone,
        payerName: p.members[0]?.policy.payer.name ?? null,
        policyNumber: p.members[0]?.policy.policyNumber ?? null,
        caseCount: p._count.cases,
        createdAt: p.createdAt.toISOString(),
      }));
    });
  }

  async profile(id: string, ctx: RequestContext): Promise<PatientProfile> {
    const patient: PatientWithInsurance = await this.rls.run(ctx, async (tx) => {
      const found = await this.repo.findById(tx, id);
      if (!found) throw new NotFoundError('PATIENT_NOT_FOUND', { id });
      actingIn(ctx, found.facilityId, 'patient:read');
      return found;
    });

    const cases = await this.cases.list({ patientId: id, limit: 200 }, ctx);
    const address = patient.address as { text?: string } | null;

    return {
      id: patient.id,
      uhid: patient.uhid,
      fullName: patient.fullName,
      gender: patient.gender,
      dateOfBirth: dateOnly(patient.dateOfBirth),
      phone: patient.phone,
      email: patient.email,
      address: address?.text ?? null,
      createdAt: patient.createdAt.toISOString(),
      insurance: patient.members.map(toInsurance),
      cases,
    };
  }
}
