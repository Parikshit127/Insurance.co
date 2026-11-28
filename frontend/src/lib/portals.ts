// The one place that maps a role to "their" portal — used by login redirect,
// each portal layout's access gate, and the landing page's "go to my console"
// link. A role not listed here (e.g. no role at all) has no portal.
export interface PortalInfo {
  path: string;
  code: string;
  title: string;
}

export const ROLE_PORTAL: Record<string, PortalInfo> = {
  INSURANCE_EXECUTIVE: { path: '/desk', code: 'P1', title: 'Insurance Desk Console' },
  INSURANCE_MANAGER: { path: '/manager', code: 'P2', title: 'Insurance Manager Console' },
  MEDICAL_OFFICER: { path: '/medical', code: 'P3', title: 'Medical Officer Console' },
  BILLING_EXECUTIVE: { path: '/billing', code: 'P4', title: 'Billing Console' },
  FINANCE_OFFICER: { path: '/finance', code: 'P5', title: 'Finance & Reconciliation Console' },
  CFO_CEO: { path: '/tower', code: 'P6', title: 'Executive Control Tower' },
  GROUP_ADMIN: { path: '/admin', code: 'P7', title: 'Group Administration Console' },
  PAYER_COORDINATOR: { path: '/payer', code: 'P8', title: 'Payer Collaboration Portal' },
  // The hospital's side: upload and track. Our own staff work the desk and
  // manager consoles across every hospital they are assigned to.
  HOSPITAL_COORDINATOR: { path: '/hospital', code: 'H1', title: 'Hospital Portal' },
  OPS_EXECUTIVE: { path: '/desk', code: 'P1', title: 'Claims Operations Console' },
  OPS_LEAD: { path: '/manager', code: 'P2', title: 'Claims Operations Lead Console' },
};

export function portalForRole(role: string | undefined | null): PortalInfo | null {
  if (!role) return null;
  return ROLE_PORTAL[role] ?? null;
}
