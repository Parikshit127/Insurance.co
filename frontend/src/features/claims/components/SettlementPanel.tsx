'use client';

import React from 'react';
import Link from 'next/link';
import type { CaseSummary } from '@insurance-os/contracts';
import { Badge } from '@/components/ui/badge';
import { useDischarge, useClaim, usePayments } from '../api/use-claims';
import { DECISION_LABEL } from '@/features/preauth/labels';
import { canSendDischargePapers, formatDateOnly, formatDateTime } from '@/features/intake/status';
import { formatINR } from '@/lib/money';

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

function Step({ title, state, children }: { title: string; state: 'done' | 'current' | 'pending'; children: React.ReactNode }) {
  return (
    <li className="relative pl-7">
      <span
        className={`absolute left-0 top-1 h-3.5 w-3.5 rounded-full border-2 ${
          state === 'done' ? 'border-blue-600 bg-blue-600' : state === 'current' ? 'border-blue-600 bg-white' : 'border-slate-300 bg-white'
        }`}
        aria-hidden
      />
      <h4 className={`text-sm font-semibold ${state === 'pending' ? 'text-slate-400' : 'text-slate-900'}`}>{title}</h4>
      <div className="mt-1">{children}</div>
    </li>
  );
}

const pending = (text: string) => <p className="text-sm text-slate-400">{text}</p>;

/** Discharge to money in the bank, as four steps the desk can read at a glance. */
export function SettlementPanel({ request }: { request: CaseSummary }) {
  const { data: discharge } = useDischarge(request.id);
  const { data: claim } = useClaim(request.id);
  const { data: payments = [] } = usePayments(request.id);

  const sent = !!request.claimRequestedAt;
  const auth = discharge?.finalAuthorisation ?? null;
  const needsFinal = discharge?.needsFinalApproval ?? false;
  const decision = claim?.decisions[0] ?? null;
  const payment = payments[0] ?? null;

  return (
    <ol className="space-y-5 border-l border-slate-200 pl-0 [&>li]:-ml-[7px]">
      <Step title="Discharge papers" state={sent ? 'done' : 'current'}>
        {sent && discharge ? (
          <dl className="divide-y divide-slate-100">
            <Line label="Sent to us">{formatDateTime(request.claimRequestedAt!)}</Line>
            <Line label="Discharged on">{formatDateOnly(discharge.dischargedOn)}</Line>
            <Line label="Final bill"><span className="font-mono">{formatINR(discharge.finalBillAmount)}</span></Line>
          </dl>
        ) : canSendDischargePapers(request) ? (
          <p className="text-sm text-slate-600">
            Not sent yet.{' '}
            <Link href={`/hospital/cases/${request.id}/discharge`} className="font-semibold text-blue-700 hover:underline">Send the discharge summary and final bill</Link>
          </p>
        ) : (
          pending('Sent once the pre-auth is decided and the patient is ready to leave.')
        )}
      </Step>

      {(needsFinal || !sent) && request.intakeKind !== 'CLAIM' && (
        <Step title="Insurer’s final approval" state={auth ? 'done' : sent ? 'current' : 'pending'}>
          {auth ? (
            <>
              <dl className="divide-y divide-slate-100">
                <Line label="Decision"><Badge variant={auth.decision === 'REJECTED' ? 'destructive' : auth.decision === 'APPROVED' ? 'success' : 'warning'}>{DECISION_LABEL[auth.decision]}</Badge></Line>
                <Line label="Insurer will pay"><span className="font-mono font-semibold">{formatINR(auth.authorisedAmount)}</span></Line>
                <Line label="Received">{formatDateTime(auth.receivedAt)}</Line>
              </dl>
              <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-900 px-4 py-3 text-white">
                <span className="text-sm">Collect from the patient</span>
                <span className="font-mono text-lg font-semibold">{formatINR(auth.patientPayable)}</span>
              </div>
              {auth.remarks && <p className="mt-2 text-sm text-slate-600">{auth.remarks}</p>}
            </>
          ) : sent ? (
            <p className="text-sm text-slate-600">Awaited. We will show here what the insurer will pay and what to collect from the patient.</p>
          ) : (
            pending('Requested when the discharge papers arrive.')
          )}
        </Step>
      )}

      <Step title="Claim" state={decision ? 'done' : claim ? 'current' : 'pending'}>
        {claim ? (
          <dl className="divide-y divide-slate-100">
            <Line label="Our claim number"><span className="font-mono">{claim.claimNumber}</span></Line>
            {claim.payerClaimNo && <Line label="Insurer’s claim number"><span className="font-mono">{claim.payerClaimNo}</span></Line>}
            <Line label="Sent to insurer">{claim.submittedAt ? formatDateTime(claim.submittedAt) : '—'}</Line>
            <Line label="Claimed"><span className="font-mono">{formatINR(claim.claimedAmount)}</span></Line>
            {decision ? (
              <>
                <Line label="Insurer’s decision"><Badge variant={decision.decision === 'REJECTED' ? 'destructive' : decision.decision === 'APPROVED' ? 'success' : 'warning'}>{DECISION_LABEL[decision.decision]}</Badge></Line>
                <Line label="Approved"><span className="font-mono font-semibold">{formatINR(decision.approvedAmount)}</span></Line>
                {decision.deductedAmount && decision.deductedAmount !== '0.00' && <Line label="Deducted"><span className="font-mono">{formatINR(decision.deductedAmount)}</span></Line>}
                {decision.remarks && <Line label="Insurer’s remarks">{decision.remarks}</Line>}
              </>
            ) : (
              <Line label="Insurer’s decision">Awaited</Line>
            )}
          </dl>
        ) : (
          pending(sent ? 'We are preparing the claim.' : 'Prepared by us after discharge.')
        )}
      </Step>

      <Step title="Payment" state={payment ? 'done' : decision && decision.decision !== 'REJECTED' ? 'current' : 'pending'}>
        {payment ? (
          <dl className="divide-y divide-slate-100">
            <Line label="Received"><span className="font-mono font-semibold">{formatINR(payment.receivedAmount)}</span></Line>
            <Line label="Credited on">{formatDateOnly(payment.paidOn)}</Line>
            <Line label="UTR"><span className="font-mono">{payment.utr ?? '—'}</span></Line>
            {payment.shortBy && <Line label="Short of the approved amount"><span className="font-mono font-semibold text-red-700">{formatINR(payment.shortBy)}</span></Line>}
          </dl>
        ) : (
          pending(decision && decision.decision !== 'REJECTED' ? 'Awaited from the insurer.' : 'After the insurer approves the claim.')
        )}
      </Step>
    </ol>
  );
}
