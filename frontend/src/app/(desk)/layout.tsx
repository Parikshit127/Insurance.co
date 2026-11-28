import { redirect } from 'next/navigation';
import { getCurrentUserServer } from '@/lib/auth';
import { portalForRole } from '@/lib/portals';
import { PortalShell } from '@/components/shared/PortalShell';

export default async function DeskLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUserServer();
  if (!user) redirect('/login');
  if (!['INSURANCE_EXECUTIVE', 'OPS_EXECUTIVE'].includes(user.primaryRole)) {
    redirect(portalForRole(user.primaryRole)?.path ?? '/');
  }

  return (
    <PortalShell code="P1" title={portalForRole(user.primaryRole)?.title ?? 'Insurance Desk Console'}>
      {children}
    </PortalShell>
  );
}
