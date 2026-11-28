'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { CaseSummary } from '@insurance-os/contracts';
import { Badge } from '@/components/ui/badge';
import { formatINR } from '@/lib/money';
import { HOSPITAL_STATUS, formatDate, nextStep } from '@/features/intake/status';

/** Cases as the hospital desk reads them: who, which insurer, where it stands, the money, and whose move it is. */
export function HospitalCaseTable({ cases, showPatient = true, emptyText }: { cases: CaseSummary[]; showPatient?: boolean; emptyText: string }) {
  if (cases.length === 0) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">{emptyText}</div>;
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[820px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
            <th className="px-4 py-2.5">Case</th>
            {showPatient && <th className="px-4 py-2.5">Patient</th>}
            <th className="px-4 py-2.5">Insurer / TPA</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="px-4 py-2.5 text-right">Requested</th>
            <th className="px-4 py-2.5 text-right">Approved</th>
            <th className="px-4 py-2.5">Next</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {cases.map((c) => {
            const status = HOSPITAL_STATUS[c.state];
            const step = nextStep(c);
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/hospital/cases/${c.id}`} className="font-mono font-medium text-blue-700 hover:underline">{c.caseNumber}</Link>
                  <div className="text-xs text-slate-500">{c.intakeKind === 'CLAIM' ? 'Direct claim' : 'Cashless'} · {formatDate(c.openedAt)}</div>
                </td>
                {showPatient && (
                  <td className="px-4 py-3">
                    <Link href={`/hospital/patients/${c.patient.id}`} className="font-medium text-slate-900 hover:underline">{c.patient.fullName}</Link>
                    <div className="font-mono text-xs text-slate-500">{c.patient.uhid}</div>
                  </td>
                )}
                <td className="px-4 py-3 text-slate-700">{c.payer.name}</td>
                <td className="px-4 py-3"><Badge variant={status.tone}>{status.label}</Badge></td>
                <td className="px-4 py-3 text-right font-mono text-slate-700">{formatINR(c.estimatedAmount ?? c.finalBillAmount)}</td>
                <td className="px-4 py-3 text-right font-mono text-slate-900">{formatINR(c.approvedAmount)}</td>
                <td className="px-4 py-3">
                  {step.action ? (
                    <Link href={step.action.href} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-200">
                      {step.action.label} <ArrowRight className="h-3 w-3" />
                    </Link>
                  ) : (
                    <span className="text-xs text-slate-400">Nothing from you</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
