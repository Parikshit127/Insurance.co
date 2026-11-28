import { redirect } from 'next/navigation';
import { getCurrentUserServer } from '@/lib/auth';
import { portalForRole } from '@/lib/portals';
import { PortalShell } from '@/components/shared/PortalShell';
import { HospitalNav } from '@/features/intake/components/HospitalNav';

export default async function HospitalLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUserServer();
  if (!user) redirect('/login');
  if (user.primaryRole !== 'HOSPITAL_COORDINATOR') {
    redirect(portalForRole(user.primaryRole)?.path ?? '/');
  }

  return (
    <PortalShell code="H1" title="Hospital Portal">
      <HospitalNav />
      {children}
    </PortalShell>
  );
}
