'use client';

import React from 'react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { SLAClock } from '@/components/shared/SLAClock';
import { MoneyCell } from '@/components/shared/MoneyCell';
import type { CaseSummary } from '@insurance-os/contracts';

interface CaseTableProps {
  cases: CaseSummary[];
  onSelectCase?: (caseItem: CaseSummary) => void;
}

export function CaseTable({ cases, onSelectCase }: CaseTableProps) {
  if (!cases || cases.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500 bg-white rounded-xl border border-slate-200">
        <p className="text-sm">No insurance cases found.</p>
      </div>
    );
  }

  const stateVariants: Record<string, 'default' | 'secondary' | 'outline' | 'success' | 'warning' | 'destructive'> = {
    INTAKE_RECEIVED: 'warning',
    REGISTERED: 'secondary',
    ELIGIBILITY_VERIFIED: 'default',
    PREAUTH_SUBMITTED: 'warning',
    PREAUTH_APPROVED: 'success',
    PREAUTH_REJECTED: 'destructive',
    TREATMENT_ONGOING: 'default',
    DISCHARGE_AUTH_PENDING: 'warning',
    DISCHARGED: 'secondary',
    CLAIM_SUBMITTED: 'warning',
    CLAIM_APPROVED: 'success',
    CLAIM_DENIED: 'destructive',
    PAID: 'success',
    RECONCILED: 'success',
    CLOSED: 'outline',
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Case Number</TableHead>
            <TableHead>Hospital</TableHead>
            <TableHead>Patient / UHID</TableHead>
            <TableHead>Payer</TableHead>
            <TableHead>State</TableHead>
            <TableHead>Approved</TableHead>
            <TableHead>Claimed</TableHead>
            <TableHead>SLA</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cases.map((c) => (
            <TableRow
              key={c.id}
              className="cursor-pointer hover:bg-blue-50/40"
              onClick={() => onSelectCase?.(c)}
            >
              <TableCell className="font-mono font-medium text-blue-600">
                {c.caseNumber}
              </TableCell>
              <TableCell className="text-sm text-slate-700">{c.facility.name}</TableCell>
              <TableCell>
                <div className="font-medium text-slate-900">{c.patient.fullName}</div>
                <div className="text-xs text-slate-500 font-mono">{c.patient.uhid}</div>
              </TableCell>
              <TableCell>
                <div className="text-sm font-medium text-slate-800">{c.payer.name}</div>
                <div className="text-xs text-slate-400">{c.payer.type}</div>
              </TableCell>
              <TableCell>
                <Badge variant={stateVariants[c.state] || 'secondary'}>
                  {c.state.replace(/_/g, ' ')}
                </Badge>
              </TableCell>
              <TableCell>
                <MoneyCell amount={c.approvedAmount} className="text-emerald-700 font-semibold" />
              </TableCell>
              <TableCell>
                <MoneyCell amount={c.claimedAmount} />
              </TableCell>
              <TableCell>
                <SLAClock state={c.slaState} deadlineAt={c.nextDeadlineAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
