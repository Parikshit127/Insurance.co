import { redirect } from 'next/navigation';
import { getCurrentUserServer } from '@/lib/auth';
import { portalForRole } from '@/lib/portals';
import { PortalShell } from '@/components/shared/PortalShell';

export default async function BillingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUserServer();
  if (!user) redirect('/login');
  if (user.primaryRole !== 'BILLING_EXECUTIVE') {
    redirect(portalForRole(user.primaryRole)?.path ?? '/');
  }

  return (
    <PortalShell code="P4" title="Billing Console">
      {children}
    </PortalShell>
  );
}
