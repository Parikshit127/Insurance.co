import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Tx } from '../../../infrastructure/postgres/rls-context';

const INSURANCE_INCLUDE = {
  members: { include: { policy: { include: { payer: { select: { id: true, name: true, type: true } } } } } },
} satisfies Prisma.PatientInclude;

const LIST_INCLUDE = { ...INSURANCE_INCLUDE, _count: { select: { cases: true } } } satisfies Prisma.PatientInclude;

export type PatientWithInsurance = Prisma.PatientGetPayload<{ include: typeof INSURANCE_INCLUDE }>;
export type PatientListRow = Prisma.PatientGetPayload<{ include: typeof LIST_INCLUDE }>;
export type MemberWithPolicy = PatientWithInsurance['members'][number];

@Injectable()
export class PatientsRepository {
  findByUhid(tx: Tx, facilityId: string, uhid: string) {
    return tx.patient.findUnique({ where: { facilityId_uhid: { facilityId, uhid } } });
  }

  create(tx: Tx, data: Prisma.PatientUncheckedCreateInput) {
    return tx.patient.create({ data });
  }

  createPolicy(tx: Tx, data: Prisma.PolicyUncheckedCreateInput) {
    return tx.policy.create({ data });
  }

  createMember(tx: Tx, data: Prisma.MemberUncheckedCreateInput) {
    return tx.member.create({ data });
  }

  findById(tx: Tx, id: string): Promise<PatientWithInsurance | null> {
    return tx.patient.findUnique({ where: { id }, include: INSURANCE_INCLUDE });
  }

  /** The insurance record a pre-auth request is made under, with the policy and payer it resolves to. */
  findMember(tx: Tx, id: string): Promise<MemberWithPolicy | null> {
    return tx.member.findUnique({ where: { id }, include: INSURANCE_INCLUDE.members.include });
  }

  list(tx: Tx, search?: string): Promise<PatientListRow[]> {
    return tx.patient.findMany({
      where: search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { uhid: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { members: { some: { memberId: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : undefined,
      include: LIST_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  findActivePayer(tx: Tx, id: string) {
    return tx.payer.findFirst({ where: { id, isActive: true } });
  }
}
