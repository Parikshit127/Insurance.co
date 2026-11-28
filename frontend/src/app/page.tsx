'use client';

import Link from 'next/link';
import {
  ShieldCheck,
  ArrowRight,
  Workflow,
  Lock,
  Activity,
  ClipboardCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCurrentUser } from '@/features/auth/api/use-auth';
import { portalForRole } from '@/lib/portals';

const FEATURES = [
  {
    icon: Workflow,
    title: 'One case, one record',
    desc: 'Eligibility through reconciliation runs against the same case and the same audited timeline — no parallel spreadsheets.',
  },
  {
    icon: Lock,
    title: 'Role-based by design',
    desc: 'Every person sees exactly the console their role grants — permissions are resolved server-side, never assumed by the client.',
  },
  {
    icon: Activity,
    title: 'Work queues, not dashboards',
    desc: 'Every operating console opens on a ranked list of what needs doing next, ordered by deadline and rupee value at stake.',
  },
  {
    icon: ClipboardCheck,
    title: 'Nothing bypasses the audit trail',
    desc: 'Every state change, submission and approval writes to an immutable case timeline.',
  },
];

export default function LandingPage() {
  const { data: user } = useCurrentUser();
  const myPortal = portalForRole(user?.primaryRole);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 text-white p-2 rounded-lg flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="font-bold text-slate-900">Hospital Insurance OS</span>
          </div>
          {user ? (
            <Link href={myPortal?.path ?? '/'}>
              <Button size="sm">Go to my console <ArrowRight className="w-4 h-4 ml-1.5" /></Button>
            </Link>
          ) : (
            <Link href="/login">
              <Button size="sm">Sign in</Button>
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-6 py-20 sm:py-28">
          <div className="max-w-2xl">
            <span className="inline-block text-xs font-semibold tracking-wide text-blue-600 bg-blue-50 rounded-full px-3 py-1 mb-5">
              END-TO-END CASHLESS &amp; REIMBURSEMENT
            </span>
            <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900">
              The operating system for hospital insurance desks
            </h1>
            <p className="mt-5 text-lg text-slate-600 leading-relaxed">
              Eligibility, pre-authorization, discharge, claims and reconciliation — one case
              record, one audited timeline, one console per role.
            </p>
            <div className="mt-8 flex items-center gap-3">
              <Link href={user ? (myPortal?.path ?? '/') : '/login'}>
                <Button size="lg" className="bg-blue-600 hover:bg-blue-700">
                  {user ? 'Go to my console' : 'Sign in to your console'}
                  <ArrowRight className="w-4 h-4 ml-2" />
                </Button>
              </Link>
            </div>
          </div>
        </section>

        <section className="border-t border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-16 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {FEATURES.map((f) => (
              <div key={f.title}>
                <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="font-semibold text-slate-900 text-sm">{f.title}</h3>
                <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 py-6">
        <div className="max-w-6xl mx-auto px-6 text-xs text-slate-400">
          Hospital Insurance OS — access is granted per role by your Group Administrator.
        </div>
      </footer>
    </div>
  );
}
