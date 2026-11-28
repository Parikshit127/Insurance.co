'use client';

import React, { useState } from 'react';
import {
  RaiseQueryInput,
  RecordPreAuthResponseInput,
  RecordFinalAuthorisationInput,
  MarkClaimSubmittedInput,
  RecordClaimDecisionInput,
  RecordPaymentInput,
} from '@insurance-os/contracts';
import type { CaseSummary } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Field, TextInput, MoneyInput, TextArea, Select, Checkbox, issuesByPath } from '@/components/shared/form-fields';
import { usePreAuthDetail, useMarkPreAuthSubmitted, useRecordPreAuthResponse } from '@/features/preauth/api/use-preauth';
import { PreAuthFormView } from '@/features/preauth/components/PreAuthFormView';
import { DECISION_LABEL, QUERY_CATEGORY_LABEL } from '@/features/preauth/labels';
import { useCaseQueries, useRaiseQuery } from '@/features/queries/api/use-queries';
import { QueryThread } from '@/features/queries/components/QueryThread';
import {
  useDischarge,
  useClaim,
  usePayments,
  useRecordFinalAuthorisation,
  useMarkClaimSubmitted,
  useRecordClaimDecision,
  useRecordPayment,
} from '@/features/claims/api/use-claims';
import { formatINR } from '@/lib/money';
import { formatDateTime } from '@/features/intake/status';

const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

type Mutation<T> = { mutate: (input: T) => void; isPending: boolean; isError: boolean; error: unknown };

/** Approved / partially approved / rejected, an amount, and remarks — the shape of every insurer decision we record. */
function DecisionForm<T>({ idPrefix, intro, amountLabel, schema, amountKey, mutation, submitLabel }: {
  idPrefix: string;
  intro: React.ReactNode;
  amountLabel: string;
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: (string | number)[]; message: string }[] } } };
  amountKey: string;
  mutation: Mutation<T>;
  submitLabel: string;
}) {
  const [decision, setDecision] = useState('APPROVED');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ decision, [amountKey]: decision === 'REJECTED' ? '' : amount, remarks });
    if (!parsed.success) return setErrors(issuesByPath(parsed.error.issues));
    setErrors({});
    mutation.mutate(parsed.data);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <p className="text-sm text-slate-700">{intro}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Decision" htmlFor={`${idPrefix}-decision`}>
          <Select id={`${idPrefix}-decision`} value={decision} onValue={setDecision}>
            <option value="APPROVED">Approved in full</option>
            <option value="PARTIALLY_APPROVED">Partially approved</option>
            <option value="REJECTED">Rejected</option>
          </Select>
        </Field>
        {decision !== 'REJECTED' && (
          <Field label={amountLabel} htmlFor={`${idPrefix}-amount`} error={errors[amountKey] && 'Enter the amount'}>
            <MoneyInput id={`${idPrefix}-amount`} value={amount} onValue={setAmount} error={errors[amountKey]} />
          </Field>
        )}
      </div>
      <Field label="Insurer’s remarks" htmlFor={`${idPrefix}-remarks`} error={errors.remarks && 'Record the reason given'} optional={decision !== 'REJECTED'}>
        <TextArea id={`${idPrefix}-remarks`} rows={2} value={remarks} onValue={setRemarks} error={errors.remarks} />
      </Field>
      {mutation.isError && <p className="text-sm text-red-700">{errorText(mutation.error, 'Could not record the decision')}</p>}
      <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Recording…' : submitLabel}</Button>
    </form>
  );
}

/** Discharge to payment: one action at a time, whichever the case is waiting on. */
function SettlementActions({ caseDetail }: { caseDetail: CaseSummary }) {
  const caseId = caseDetail.id;
  const { data: discharge } = useDischarge(caseId);
  const { data: claim } = useClaim(caseId);
  const { data: payments = [] } = usePayments(caseId);
  const finalAuth = useRecordFinalAuthorisation(caseId);
  const submitClaim = useMarkClaimSubmitted(caseId);
  const claimDecision = useRecordClaimDecision(caseId);
  const recordPayment = useRecordPayment(caseId);

  const [claimedAmount, setClaimedAmount] = useState('');
  const [payerClaimNo, setPayerClaimNo] = useState('');
  const [claimErrors, setClaimErrors] = useState<Record<string, string>>({});
  const [payAmount, setPayAmount] = useState('');
  const [utr, setUtr] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [payErrors, setPayErrors] = useState<Record<string, string>>({});

  if (!caseDetail.claimRequestedAt) return null;
  const auth = discharge?.finalAuthorisation;
  const suggested = caseDetail.intakeKind === 'CLAIM' ? caseDetail.finalBillAmount : caseDetail.approvedAmount;

  return (
    <section className="space-y-4">
      <h4 className="text-sm font-semibold text-slate-900">Discharge, claim and payment</h4>
      <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-4 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-slate-500">Final bill</dt><dd className="font-mono">{formatINR(caseDetail.finalBillAmount)}</dd></div>
        <div><dt className="text-xs text-slate-500">Final approval</dt><dd className="font-mono">{auth ? formatINR(auth.authorisedAmount) : discharge?.needsFinalApproval ? 'Awaited' : 'Not needed'}</dd></div>
        <div><dt className="text-xs text-slate-500">Claimed</dt><dd className="font-mono">{claim ? formatINR(claim.claimedAmount) : '—'}</dd></div>
        <div><dt className="text-xs text-slate-500">Received</dt><dd className="font-mono">{payments[0] ? formatINR(payments[0].receivedAmount) : '—'}</dd></div>
      </dl>

      {caseDetail.state === 'DISCHARGE_AUTH_PENDING' && (
        <DecisionForm
          idPrefix="final"
          intro={<>The hospital has sent the discharge summary and a final bill of <strong>{formatINR(caseDetail.finalBillAmount)}</strong> (pre-auth approved {formatINR(caseDetail.approvedAmount)}). Send them to the insurer, then record its final approval. The patient is waiting to leave.</>}
          amountLabel="Amount the insurer will pay"
          schema={RecordFinalAuthorisationInput}
          amountKey="authorisedAmount"
          mutation={finalAuth}
          submitLabel="Record final approval"
        />
      )}

      {caseDetail.state === 'DISCHARGED' && (
        <form
          noValidate
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = MarkClaimSubmittedInput.safeParse({ claimedAmount: claimedAmount || suggested || '', payerClaimNo });
            if (!parsed.success) return setClaimErrors(issuesByPath(parsed.error.issues));
            setClaimErrors({});
            submitClaim.mutate(parsed.data);
          }}
        >
          <p className="text-sm text-slate-700">Submit the claim to the insurer with the documents on this case, then record it here.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Amount claimed" htmlFor="claimedAmount" error={claimErrors.claimedAmount && 'Enter the amount claimed'} hint={suggested ? `Leave blank to claim ${formatINR(suggested)}` : undefined}>
              <MoneyInput id="claimedAmount" value={claimedAmount} onValue={setClaimedAmount} error={claimErrors.claimedAmount} />
            </Field>
            <Field label="Insurer’s claim number" htmlFor="payerClaimNo" optional>
              <TextInput id="payerClaimNo" value={payerClaimNo} onValue={setPayerClaimNo} />
            </Field>
          </div>
          {submitClaim.isError && <p className="text-sm text-red-700">{errorText(submitClaim.error, 'Could not record the claim')}</p>}
          <Button type="submit" disabled={submitClaim.isPending}>{submitClaim.isPending ? 'Recording…' : 'Record claim as sent to insurer'}</Button>
        </form>
      )}

      {(caseDetail.state === 'CLAIM_SUBMITTED' || caseDetail.state === 'CLAIM_QUERIED') && claim && (
        <DecisionForm
          idPrefix="claim"
          intro={<>Claim <span className="font-mono">{claim.claimNumber}</span> for {formatINR(claim.claimedAmount)} is with the insurer. Record its decision when it arrives.</>}
          amountLabel="Amount approved"
          schema={RecordClaimDecisionInput}
          amountKey="approvedAmount"
          mutation={claimDecision}
          submitLabel="Record claim decision"
        />
      )}

      {caseDetail.state === 'PAYMENT_PENDING' && (
        <form
          noValidate
          className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = RecordPaymentInput.safeParse({ amount: payAmount, utr, paidOn });
            if (!parsed.success) return setPayErrors(issuesByPath(parsed.error.issues));
            setPayErrors({});
            recordPayment.mutate(parsed.data);
          }}
        >
          <p className="text-sm text-slate-700">The claim is approved for <strong>{formatINR(caseDetail.approvedAmount)}</strong>. Record the bank credit when it arrives. A lower amount is kept as a short payment.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Amount credited" htmlFor="payAmount" error={payErrors.amount && 'Enter the amount received'}>
              <MoneyInput id="payAmount" value={payAmount} onValue={setPayAmount} error={payErrors.amount} />
            </Field>
            <Field label="UTR" htmlFor="utr" error={payErrors.utr && 'Enter the UTR from the bank statement'}>
              <TextInput id="utr" value={utr} onValue={setUtr} error={payErrors.utr} />
            </Field>
            <Field label="Credited on" htmlFor="paidOn" error={payErrors.paidOn && 'Enter the date'}>
              <TextInput id="paidOn" type="date" value={paidOn} onValue={setPaidOn} error={payErrors.paidOn} />
            </Field>
          </div>
          {recordPayment.isError && <p className="text-sm text-red-700">{errorText(recordPayment.error, 'Could not record the payment')}</p>}
          <Button type="submit" disabled={recordPayment.isPending}>{recordPayment.isPending ? 'Recording…' : 'Record payment'}</Button>
        </form>
      )}

      {payments[0]?.shortBy && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          Short payment: {formatINR(payments[0].shortBy)} less than approved. Following it up with the insurer is not built on this console yet.
        </p>
      )}
    </section>
  );
}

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
      <SettlementActions caseDetail={caseDetail} />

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
