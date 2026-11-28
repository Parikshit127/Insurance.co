import { PrismaClient } from '@prisma/client';
import { seedRolesAndPermissions } from './seed/roles';
import { hashPassword } from '../src/modules/identity/application/password';

const prisma = new PrismaClient();

const DEMO_USERS: { role: string; email: string; displayName: string }[] = [
  { role: 'INSURANCE_EXECUTIVE', email: 'executive@meridian.demo', displayName: 'Rahul S.' },
  { role: 'INSURANCE_MANAGER', email: 'manager@meridian.demo', displayName: 'Priya N.' },
  { role: 'MEDICAL_OFFICER', email: 'medical@meridian.demo', displayName: 'Dr. Arjun K.' },
  { role: 'BILLING_EXECUTIVE', email: 'billing@meridian.demo', displayName: 'Sanjay T.' },
  { role: 'FINANCE_OFFICER', email: 'finance@meridian.demo', displayName: 'Meera V.' },
  { role: 'CFO_CEO', email: 'cfo@meridian.demo', displayName: 'Anand R.' },
  { role: 'GROUP_ADMIN', email: 'admin@meridian.demo', displayName: 'Kavya S.' },
  { role: 'PAYER_COORDINATOR', email: 'payer@meridian.demo', displayName: 'External Coordinator' },
  { role: 'HOSPITAL_COORDINATOR', email: 'coordinator@meridian.demo', displayName: 'Neha D.' },
];

// Two more fictional hospitals, so the ops queue has more than one tenant in it.
const EXTRA_HOSPITALS = [
  {
    groupId: 'group_sahyadri', groupName: 'Sahyadri Care Hospitals',
    hospitalId: 'hosp_sahyadri', hospitalName: 'Sahyadri Care Hospital', city: 'Nashik', state: 'Maharashtra',
    facilityId: 'facility_sahyadri', code: 'SAH-NSK-01', bedCount: 140,
    coordinator: { email: 'coordinator@sahyadri.demo', displayName: 'Imran Q.' },
  },
  {
    groupId: 'group_lotus', groupName: 'Lotus Multispeciality',
    hospitalId: 'hosp_lotus', hospitalName: 'Lotus Multispeciality Hospital', city: 'Indore', state: 'Madhya Pradesh',
    facilityId: 'facility_lotus', code: 'LOT-IDR-01', bedCount: 90,
    coordinator: { email: 'coordinator@lotus.demo', displayName: 'Ritu M.' },
  },
];

// Our own staff — one role scope per hospital they cover.
const OPS_USERS = [
  { role: 'OPS_EXECUTIVE', email: 'ops@claimdesk.demo', displayName: 'Farah K.' },
  { role: 'OPS_LEAD', email: 'opslead@claimdesk.demo', displayName: 'Vikram B.' },
];

const EXTRA_PAYERS: { code: string; type: 'INSURER' | 'TPA'; name: string }[] = [
  { code: 'NORTHSTAR', type: 'INSURER', name: 'Northstar Health Insurance' },
  { code: 'MEDISURE_TPA', type: 'TPA', name: 'MediSure TPA Services' },
  { code: 'UNITYCARE_TPA', type: 'TPA', name: 'UnityCare Health TPA' },
];

const DEMO_PASSWORD = 'Passw0rd!';

function hoursAgo(hours: number): Date {
  return new Date(Date.now() - hours * 60 * 60 * 1000);
}

async function main() {
  console.log('Seeding demo tenant...');

  // A fictional hospital — seeding a real one would make every demo look like
  // a customer relationship that does not exist (PHASE-0-1-BUILD.md P0-23).
  const group = await prisma.hospitalGroup.upsert({
    where: { id: 'group_default' },
    update: {},
    create: { id: 'group_default', name: 'Meridian Healthcare Group', legalName: 'Meridian Healthcare Group Pvt Ltd' },
  });

  const hospital = await prisma.hospital.upsert({
    where: { id: 'hosp_default' },
    update: {},
    create: { id: 'hosp_default', groupId: group.id, name: 'Meridian City Hospital', city: 'Pune', state: 'Maharashtra' },
  });

  const facility = await prisma.facility.upsert({
    where: { id: 'facility_default' },
    update: {},
    create: { id: 'facility_default', hospitalId: hospital.id, code: 'MER-PUN-01', name: 'Meridian City Hospital — Main Campus', bedCount: 320 },
  });

  const roleIdByKey = await seedRolesAndPermissions(prisma);

  async function ensureUserWithScope(demo: { role: string; email: string; displayName: string }, facilityId: string) {
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const user = await prisma.user.upsert({
      where: { email: demo.email },
      update: {},
      create: {
        email: demo.email,
        displayName: demo.displayName,
        subject: `local:${demo.email}`,
        passwordHash,
      },
    });

    const existingScope = await prisma.userRoleScope.findFirst({
      where: { userId: user.id, roleId: roleIdByKey[demo.role], facilityId },
    });
    if (!existingScope) {
      await prisma.userRoleScope.create({
        data: { userId: user.id, roleId: roleIdByKey[demo.role], facilityId },
      });
    }
  }

  for (const demo of DEMO_USERS) {
    await ensureUserWithScope(demo, facility.id);
  }

  const facilityIds = [facility.id];
  for (const h of EXTRA_HOSPITALS) {
    await prisma.hospitalGroup.upsert({ where: { id: h.groupId }, update: {}, create: { id: h.groupId, name: h.groupName } });
    await prisma.hospital.upsert({
      where: { id: h.hospitalId },
      update: {},
      create: { id: h.hospitalId, groupId: h.groupId, name: h.hospitalName, city: h.city, state: h.state },
    });
    await prisma.facility.upsert({
      where: { id: h.facilityId },
      update: {},
      create: { id: h.facilityId, hospitalId: h.hospitalId, code: h.code, name: h.hospitalName, bedCount: h.bedCount },
    });
    await ensureUserWithScope({ role: 'HOSPITAL_COORDINATOR', ...h.coordinator }, h.facilityId);
    facilityIds.push(h.facilityId);
  }

  for (const ops of OPS_USERS) {
    for (const facilityId of facilityIds) await ensureUserWithScope(ops, facilityId);
  }

  for (const p of EXTRA_PAYERS) {
    await prisma.payer.upsert({
      where: { code: p.code },
      update: {},
      create: {
        code: p.code,
        type: p.type,
        name: p.name,
        ...(p.type === 'INSURER' ? { insurer: { create: { name: p.name } } } : { tpa: { create: { name: p.name } } }),
      },
    });
  }

  // A minimal payer + policy + patient so the demo tenant isn't an empty shell.
  const payer = await prisma.payer.upsert({
    where: { code: 'STARHEALTH' },
    update: {},
    create: {
      code: 'STARHEALTH',
      type: 'INSURER',
      name: 'Star Assure General Insurance',
      insurer: { create: { name: 'Star Assure General Insurance' } },
    },
  });

  const policy = await prisma.policy.upsert({
    where: { id: 'policy_default' },
    update: {},
    create: {
      id: 'policy_default',
      facilityId: facility.id,
      payerId: payer.id,
      policyNumber: 'SA-2026-004821',
      productName: 'Family Health Optima',
      sumInsured: 500000,
    },
  });

  const patient = await prisma.patient.upsert({
    where: { facilityId_uhid: { facilityId: facility.id, uhid: 'MER-UHID-1001' } },
    update: {},
    create: {
      facilityId: facility.id,
      uhid: 'MER-UHID-1001',
      fullName: 'Asha Patil',
      gender: 'FEMALE',
      phone: '9800000001',
    },
  });

  const demoCases: {
    id: string;
    caseNumber: string;
    state: 'REGISTERED' | 'ELIGIBILITY_VERIFIED' | 'PREAUTH_SUBMITTED';
    estimatedAmount: number;
    openedAt: Date;
  }[] = [
    { id: 'case_demo_1', caseNumber: 'INS-2026-100001', state: 'REGISTERED', estimatedAmount: 85000, openedAt: hoursAgo(3) },
    { id: 'case_demo_2', caseNumber: 'INS-2026-100002', state: 'ELIGIBILITY_VERIFIED', estimatedAmount: 210000, openedAt: hoursAgo(20) },
    { id: 'case_demo_3', caseNumber: 'INS-2026-100003', state: 'PREAUTH_SUBMITTED', estimatedAmount: 640000, openedAt: hoursAgo(60) },
  ];

  for (const demoCase of demoCases) {
    const created = await prisma.insuranceCase.upsert({
      where: { id: demoCase.id },
      update: {},
      create: {
        id: demoCase.id,
        facilityId: facility.id,
        caseNumber: demoCase.caseNumber,
        state: demoCase.state,
        mode: 'CASHLESS',
        patientId: patient.id,
        payerId: payer.id,
        policyId: policy.id,
        estimatedAmount: demoCase.estimatedAmount,
        openedAt: demoCase.openedAt,
      },
    });

    const existingEvent = await prisma.caseEvent.findFirst({ where: { caseId: created.id, sequence: 1 } });
    if (!existingEvent) {
      await prisma.caseEvent.create({
        data: {
          facilityId: facility.id,
          caseId: created.id,
          sequence: 1,
          type: 'CASE_REGISTERED',
          toState: 'REGISTERED',
          occurredAt: demoCase.openedAt,
          hash: crypto.randomUUID(),
          payload: { seed: true },
        },
      });
    }
  }

  console.log('Seed complete (password "Passw0rd!" for all): 9 Meridian users, 3 hospitals each with a coordinator, 2 ops users across all 3, 4 payers, 3 demo cases.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
