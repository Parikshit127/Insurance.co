// Pure domain — no Prisma, no Nest decorators. The single source of truth for
// what a role can do; seeded verbatim into Role/Permission/RolePermission by
// backend/prisma/seed/roles.ts, and referenced by @RequirePermission(...) call
// sites. Foundation Document §9.1 is the source for the eight roles and their
// Can/Cannot boundaries.

export const ROLE_KEYS = [
  'INSURANCE_EXECUTIVE',
  'INSURANCE_MANAGER',
  'MEDICAL_OFFICER',
  'BILLING_EXECUTIVE',
  'FINANCE_OFFICER',
  'CFO_CEO',
  'GROUP_ADMIN',
  'PAYER_COORDINATOR',
  'HOSPITAL_COORDINATOR',
  'OPS_EXECUTIVE',
  'OPS_LEAD',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_LABELS: Record<RoleKey, string> = {
  INSURANCE_EXECUTIVE: 'Insurance Executive',
  INSURANCE_MANAGER: 'Insurance Manager',
  MEDICAL_OFFICER: 'Medical Officer',
  BILLING_EXECUTIVE: 'Billing Executive',
  FINANCE_OFFICER: 'Finance & Recon Officer',
  CFO_CEO: 'CFO / CEO',
  GROUP_ADMIN: 'Group Administrator',
  PAYER_COORDINATOR: 'Payer Coordinator (external)',
  HOSPITAL_COORDINATOR: 'Hospital Coordinator',
  OPS_EXECUTIVE: 'Claims Operations Executive',
  OPS_LEAD: 'Claims Operations Lead',
};

export const PERMISSIONS = [
  'identity:manage_users',
  'case:create',
  'case:read',
  'case:transition',
  'eligibility:create',
  'eligibility:read',
  'preauth:submit',
  'preauth:read',
  'intake:create',
  'document:upload',
  'document:read',
  'patient:create',
  'patient:read',
  'preauth:request',
  'preauth:record_response',
  'query:raise',
  'query:read',
  'query:respond',
  'claim:request',
  'claim:process',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * No wildcard for anyone, including Group Admin — §9.1 is explicit that Group
 * Admin "cannot ... act on cases", so it does not get case:create/transition.
 * Payer Coordinator gets nothing yet: the doc scopes them to "the specific case
 * shared with them", a per-case grant this slice doesn't model — safer to deny
 * everything than to approximate it with a facility-wide permission.
 */
export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  INSURANCE_EXECUTIVE: [
    'case:create', 'case:read', 'case:transition',
    'eligibility:create', 'eligibility:read',
    'preauth:submit', 'preauth:read',
    'document:upload', 'document:read',
  ],
  INSURANCE_MANAGER: [
    'case:create', 'case:read', 'case:transition',
    'eligibility:create', 'eligibility:read',
    'preauth:submit', 'preauth:read',
    'document:upload', 'document:read',
  ],
  MEDICAL_OFFICER: ['case:read'],
  BILLING_EXECUTIVE: ['case:read'],
  FINANCE_OFFICER: ['case:read'],
  CFO_CEO: ['case:read'],
  GROUP_ADMIN: ['identity:manage_users', 'case:read'],
  PAYER_COORDINATOR: [],
  // The hospital's side: open a request, upload against it, follow its status.
  // No transition, no submission — processing the case is ours.
  HOSPITAL_COORDINATOR: [
    'intake:create', 'case:read', 'document:upload', 'document:read',
    'patient:create', 'patient:read', 'preauth:request', 'preauth:read',
    'query:read', 'query:respond', 'claim:request',
  ],
  // Our side. Granted per hospital the executive is assigned to.
  OPS_EXECUTIVE: [
    'case:create', 'case:read', 'case:transition',
    'eligibility:create', 'eligibility:read',
    'preauth:submit', 'preauth:read',
    'intake:create', 'document:upload', 'document:read',
    'patient:read', 'preauth:record_response', 'query:raise', 'query:read', 'query:respond',
    'claim:process',
  ],
  OPS_LEAD: [
    'case:create', 'case:read', 'case:transition',
    'eligibility:create', 'eligibility:read',
    'preauth:submit', 'preauth:read',
    'intake:create', 'document:upload', 'document:read',
    'patient:read', 'preauth:record_response', 'query:raise', 'query:read', 'query:respond',
    'claim:process',
  ],
};
