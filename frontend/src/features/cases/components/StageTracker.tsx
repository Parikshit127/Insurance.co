import React from 'react';
import { Check, X } from 'lucide-react';
import type { CaseSummary } from '@insurance-os/contracts';
import { caseSteps } from '@/features/intake/status';

/** Where the case is on its way from request to payment. Position is carried by text and icon, not colour alone. */
export function StageTracker({ request }: { request: Pick<CaseSummary, 'state' | 'intakeKind'> }) {
  const { steps, index, stopped, done } = caseSteps(request);

  return (
    <ol className="flex w-full items-start" aria-label="Case progress">
      {steps.map((label, i) => {
        const isPast = i < index || (done && i === index);
        const isCurrent = i === index && !done;
        const isStopped = isCurrent && stopped;
        return (
          <li key={label} className="relative min-w-0 flex-1" aria-current={isCurrent ? 'step' : undefined}>
            {i > 0 && (
              <span className={`absolute right-1/2 top-3.5 h-0.5 w-full -translate-y-1/2 ${i <= index ? 'bg-blue-600' : 'bg-slate-200'}`} aria-hidden />
            )}
            <div className="relative flex flex-col items-center gap-2 px-1">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-semibold ${
                  isStopped ? 'border-red-600 bg-red-600 text-white'
                  : isPast ? 'border-blue-600 bg-blue-600 text-white'
                  : isCurrent ? 'border-blue-600 bg-white text-blue-700 ring-4 ring-blue-100'
                  : 'border-slate-300 bg-white text-slate-400'
                }`}
              >
                {isStopped ? <X className="h-4 w-4" /> : isPast ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className={`text-center text-xs leading-tight ${isCurrent ? 'font-semibold text-slate-900' : isPast ? 'text-slate-600' : 'text-slate-400'}`}>
                {label}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
