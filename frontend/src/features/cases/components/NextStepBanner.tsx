import React from 'react';
import Link from 'next/link';
import { ArrowRight, Hourglass, CircleCheck, CircleAlert, CircleX } from 'lucide-react';
import type { CaseSummary } from '@insurance-os/contracts';
import { nextStep } from '@/features/intake/status';

const STYLE = {
  action: { box: 'border-amber-300 bg-amber-50', text: 'text-amber-950', icon: CircleAlert, iconColor: 'text-amber-600', label: 'Your turn' },
  waiting: { box: 'border-slate-200 bg-white', text: 'text-slate-900', icon: Hourglass, iconColor: 'text-slate-400', label: 'Nothing to do' },
  good: { box: 'border-emerald-200 bg-emerald-50', text: 'text-emerald-950', icon: CircleCheck, iconColor: 'text-emerald-600', label: 'Good news' },
  bad: { box: 'border-red-200 bg-red-50', text: 'text-red-950', icon: CircleX, iconColor: 'text-red-600', label: 'Attention' },
} as const;

/** What the desk should do about this case right now — or that there is nothing to do, and who has it. */
export function NextStepBanner({ request }: { request: CaseSummary }) {
  const step = nextStep(request);
  const s = STYLE[step.tone];
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border px-5 py-4 ${s.box}`}>
      <s.icon className={`h-6 w-6 shrink-0 ${s.iconColor}`} aria-hidden />
      <div className={`min-w-0 flex-1 ${s.text}`}>
        <div className="text-xs font-semibold uppercase tracking-wide opacity-70">{s.label}</div>
        <div className="text-base font-semibold">{step.title}</div>
        <p className="text-sm opacity-90">{step.body}</p>
      </div>
      {step.action && (
        <Link
          href={step.action.href}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
        >
          {step.action.label} <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  );
}
