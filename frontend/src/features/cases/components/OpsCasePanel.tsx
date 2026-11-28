'use client';

import React, { useState } from 'react';
import { RaiseQueryInput, RecordPreAuthResponseInput } from '@insurance-os/contracts';
import type { CaseSummary } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, TextInput, MoneyInput, TextArea, Select, Checkbox, issuesByPath } from '@/components/shared/form-fields';
import { usePreAuthDetail, useMarkPreAuthSubmitted, useRecordPreAuthResponse } from '@/features/preauth/api/use-preauth';
import { PreAuthFormView } from '@/features/preauth/components/PreAuthFormView';
import { DECISION_LABEL, QUERY_CATEGORY_LABEL } from '@/features/preauth/labels';
import { useCaseQueries, useRaiseQuery } from '@/features/queries/api/use-queries';
import { QueryThread } from '@/features/queries/components/QueryThread';
import { formatINR } from '@/lib/money';
import { formatDateTime } from '@/features/intake/status';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/** Our side of a hospital-filed case: read the request, send it, record the insurer's answer, raise and close queries. */
export function OpsCasePanel({ caseDetail }: { caseDetail: CaseSummary }) {
  const caseId = caseDetail.id;
  const { data: preAuths = [] } = usePreAuthDetail(caseId);
  const { data: queries = [] } = useCaseQueries(caseId);
  const markSubmitted = useMarkPreAuthSubmitted(caseId);
  const recordResponse = useRecordPreAuthResponse(caseId);
  const raiseQuery = useRaiseQuery(caseId);

  const preAuth = preAuths.find((p) => p.form) ?? null;

  const [payerRef, setPayerRef] = useState('');
  const [decision, setDecision] = useState('APPROVED');
  const [approvedAmount, setApprovedAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [decisionErrors, setDecisionErrors] = useState<Record<string, string>>({});
  const [category, setCategory] = useState('DOCUMENT_REQUEST');
  const [askText, setAskText] = useState('');
  const [fromPayer, setFromPayer] = useState(true);
  const [dueInHours, setDueInHours] = useState('6');
  const [queryErrors, setQueryErrors] = useState<Record<string, string>>({});

  function submitDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!preAuth) return;
    const parsed = RecordPreAuthResponseInput.safeParse({ decision, approvedAmount: decision === 'REJECTED' ? '' : approvedAmount, remarks });
    if (!parsed.success) return setDecisionErrors(issuesByPath(parsed.error.issues));
    setDecisionErrors({});
    recordResponse.mutate({ preAuthId: preAuth.id, input: parsed.data });
  }

  function submitQuery(e: React.FormEvent) {
    e.preventDefault();
    const parsed = RaiseQueryInput.safeParse({ category, askText, fromPayer, dueInHours });
    if (!parsed.success) return setQueryErrors(issuesByPath(parsed.error.issues));
    setQueryErrors({});
    raiseQuery.mutate(parsed.data, { onSuccess: () => setAskText('') });
  }

  return (
    <div className="space-y-6">
      {caseDetail.claimRequestedAt && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <strong>The hospital has sent the discharge papers.</strong> Final bill {formatINR(caseDetail.finalBillAmount)}, sent {formatDateTime(caseDetail.claimRequestedAt)}.
          Building the claim from them is the next piece to be built on this console.
        </div>
      )}

      {preAuth && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Pre-auth request <span className="ml-1 font-mono text-xs font-normal text-slate-500">{preAuth.referenceNo}</span></h4>
            <Badge variant="secondary">{preAuth.state}</Badge>
          </div>

          <details className="rounded-lg border border-slate-200 p-4" open={preAuth.state === 'DRAFT'}>
            <summary className="cursor-pointer text-sm font-medium text-blue-700">Request form as filed by the hospital</summary>
            <div className="mt-4"><PreAuthFormView preAuth={preAuth} /></div>
          </details>

          {preAuth.state === 'DRAFT' && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm text-slate-700">Submit this to the insurer on their portal or by email, then record it here. Recording it starts the insurer’s clock.</p>
              <Field label="Insurer’s acknowledgement / claim reference" htmlFor="payerRef" optional>
                <TextInput id="payerRef" value={payerRef} onValue={setPayerRef} />
              </Field>
              {markSubmitted.isError && <p className="text-sm text-red-700">{errorText(markSubmitted.error, 'Could not record the submission')}</p>}
              <Button
                disabled={markSubmitted.isPending}
                onClick={() => markSubmitted.mutate({ preAuthId: preAuth.id, input: { channel: 'MANUAL', payerReferenceNo: payerRef.trim() || undefined } })}
              >
                {markSubmitted.isPending ? 'Recording…' : 'Record as sent to insurer'}
              </Button>
            </div>
          )}

          {(preAuth.state === 'SUBMITTED' || preAuth.state === 'ACKNOWLEDGED') && (
            <form onSubmit={submitDecision} noValidate className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm text-slate-700">
                Sent {preAuth.submittedAt && formatDateTime(preAuth.submittedAt)} · requested {formatINR(preAuth.requestedAmount)}. Record the insurer’s decision when it arrives.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Decision" htmlFor="decision">
                  <Select id="decision" value={decision} onValue={setDecision}>
                    <option value="APPROVED">Approved in full</option>
                    <option value="PARTIALLY_APPROVED">Partially approved</option>
                    <option value="REJECTED">Rejected</option>
                  </Select>
                </Field>
                {decision !== 'REJECTED' && (
                  <Field label="Approved amount" htmlFor="approvedAmount" error={decisionErrors.approvedAmount && 'Enter the approved amount'}>
                    <MoneyInput id="approvedAmount" value={approvedAmount} onValue={setApprovedAmount} error={decisionErrors.approvedAmount} />
                  </Field>
                )}
              </div>
              <Field label="Insurer’s remarks" htmlFor="remarks" error={decisionErrors.remarks && 'Record the reason given for the rejection'} optional={decision !== 'REJECTED'}>
                <TextArea id="remarks" rows={2} value={remarks} onValue={setRemarks} error={decisionErrors.remarks} />
              </Field>
              {recordResponse.isError && <p className="text-sm text-red-700">{errorText(recordResponse.error, 'Could not record the decision')}</p>}
              <Button type="submit" disabled={recordResponse.isPending}>{recordResponse.isPending ? 'Recording…' : 'Record decision'}</Button>
            </form>
          )}

          {preAuth.responses.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 px-4 py-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">{DECISION_LABEL[r.decision]}{r.approvedAmount && ` — ${formatINR(r.approvedAmount)}`}</span>
                <span className="text-xs text-slate-500">{formatDateTime(r.receivedAt)}</span>
              </div>
              {r.remarks && <p className="mt-1 text-slate-600">{r.remarks}</p>}
            </div>
          ))}
        </section>
      )}

      <section className="space-y-4">
        <h4 className="text-sm font-semibold text-slate-900">Queries</h4>
        <QueryThread queries={queries} viewer="ops" />

        <form onSubmit={submitQuery} noValidate className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="text-sm font-medium text-slate-700">Raise a query to the hospital</div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="About" htmlFor="queryCategory">
              <Select id="queryCategory" value={category} onValue={setCategory}>
                {Object.entries(QUERY_CATEGORY_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </Select>
            </Field>
            <Field label="Answer needed within (hours)" htmlFor="dueInHours" error={queryErrors.dueInHours && 'Enter a number of hours'}>
              <TextInput id="dueInHours" inputMode="numeric" value={dueInHours} onValue={setDueInHours} error={queryErrors.dueInHours} />
            </Field>
          </div>
          <Field label="What is needed" htmlFor="askText" error={queryErrors.askText && 'Say what the hospital needs to provide'}>
            <TextArea id="askText" rows={2} value={askText} onValue={setAskText} error={queryErrors.askText} />
          </Field>
          <Checkbox id="fromPayer" checked={fromPayer} onChange={setFromPayer} label="The insurer asked this (pauses the case as queried until it is closed)" />
          {raiseQuery.isError && <p className="text-sm text-red-700">{errorText(raiseQuery.error, 'Could not raise the query')}</p>}
          <Button type="submit" variant="outline" disabled={raiseQuery.isPending}>{raiseQuery.isPending ? 'Sending…' : 'Send query to hospital'}</Button>
        </form>
      </section>
    </div>
  );
}
