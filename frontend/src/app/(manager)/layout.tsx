import { redirect } from 'next/navigation';
import { getCurrentUserServer } from '@/lib/auth';
import { portalForRole } from '@/lib/portals';
import { PortalShell } from '@/components/shared/PortalShell';

export default async function ManagerLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUserServer();
  if (!user) redirect('/login');
  if (!['INSURANCE_MANAGER', 'OPS_LEAD'].includes(user.primaryRole)) {
    redirect(portalForRole(user.primaryRole)?.path ?? '/');
  }

  return (
    <PortalShell code="P2" title={portalForRole(user.primaryRole)?.title ?? 'Insurance Manager Console'}>
      {children}
    </PortalShell>
  );
}
