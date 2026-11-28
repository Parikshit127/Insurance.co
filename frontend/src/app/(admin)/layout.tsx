import { redirect } from 'next/navigation';
import { getCurrentUserServer } from '@/lib/auth';
import { portalForRole } from '@/lib/portals';
import { PortalShell } from '@/components/shared/PortalShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUserServer();
  if (!user) redirect('/login');
  if (user.primaryRole !== 'GROUP_ADMIN') {
    redirect(portalForRole(user.primaryRole)?.path ?? '/');
  }

  return (
    <PortalShell code="P7" title="Group Administration Console">
      {children}
    </PortalShell>
  );
}
