import React from 'react';
import { Check, X } from 'lucide-react';
import type { CaseState } from '@insurance-os/contracts';
import { CASE_STEPS, caseStep } from '@/features/intake/status';

/** Where the case is on its way from request to payment. Position is carried by text and icon, not colour alone. */
export function StageTracker({ state, claimRequested }: { state: CaseState; claimRequested: boolean }) {
  const { index, stopped, done } = caseStep(state, claimRequested);

  return (
    <ol className="flex w-full items-start" aria-label="Case progress">
      {CASE_STEPS.map((label, i) => {
        const isPast = i < index || (done && i === index);
        const isCurrent = i === index && !done;
        const isStopped = isCurrent && stopped;
        return (
          <li key={label} className="relative flex-1 min-w-0" aria-current={isCurrent ? 'step' : undefined}>
            {i > 0 && (
              <span className={`absolute right-1/2 top-3 h-0.5 w-full -translate-y-1/2 ${i <= index ? 'bg-blue-600' : 'bg-slate-200'}`} aria-hidden />
            )}
            <div className="relative flex flex-col items-center gap-1.5 px-1">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-semibold ${
                  isStopped ? 'border-red-600 bg-red-600 text-white'
                  : isPast ? 'border-blue-600 bg-blue-600 text-white'
                  : isCurrent ? 'border-blue-600 bg-white text-blue-700'
                  : 'border-slate-300 bg-white text-slate-400'
                }`}
              >
                {isStopped ? <X className="h-3.5 w-3.5" /> : isPast ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={`text-center text-[11px] leading-tight ${isCurrent ? 'font-semibold text-slate-900' : isPast ? 'text-slate-600' : 'text-slate-400'}`}>
                {label}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
