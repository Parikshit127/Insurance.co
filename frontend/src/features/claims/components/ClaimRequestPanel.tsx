'use client';

import React, { useState } from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { ClaimRequestInput, CLAIM_REQUIRED_DOCUMENTS } from '@insurance-os/contracts';
import type { CaseSummary, DocumentSummary } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Field, TextInput, MoneyInput, TextArea, issuesByPath } from '@/components/shared/form-fields';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { DOCUMENT_TYPE_LABEL } from '@/features/documents/document-types';
import { useRequestClaim } from '../api/use-claims';
import { formatINR } from '@/lib/money';
import { formatDateTime } from '@/features/intake/status';

const CAN_REQUEST = ['INTAKE_RECEIVED', 'PREAUTH_APPROVED', 'TREATMENT_ONGOING', 'DISCHARGE_AUTH_PENDING', 'DISCHARGED', 'PREAUTH_REJECTED'];

/**
 * At discharge: upload the discharge summary and final bill, then hand the
 * case to the claims team. The server refuses the hand-over unless both
 * documents are really on the case; the checklist here mirrors that.
 */
export function ClaimRequestPanel({ request, documents }: { request: CaseSummary; documents: DocumentSummary[] }) {
  const queue = useUploadQueue();
  const requestClaim = useRequestClaim(request.id);
  const [dischargedOn, setDischargedOn] = useState('');
  const [finalBillAmount, setFinalBillAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);

  if (request.claimRequestedAt) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
        <div className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Discharge papers sent to the claims team</div>
        <p className="mt-1">
          Sent {formatDateTime(request.claimRequestedAt)} · Final bill <span className="font-mono">{formatINR(request.finalBillAmount)}</span>.
          We are building the claim; its progress will show on this page.
        </p>
      </div>
    );
  }

  if (!CAN_REQUEST.includes(request.state)) {
    return (
      <p className="text-sm text-slate-500">
        Once the insurer has decided the pre-auth and the patient is discharged, upload the discharge summary and final bill here to start the claim.
      </p>
    );
  }

  const present = new Set(documents.filter((d) => d.scanState === 'CLEAN').map((d) => d.type));
  const missing = CLAIM_REQUIRED_DOCUMENTS.filter((t) => !present.has(t));
  const pending = queue.files.filter((f) => f.status === 'queued' || f.status === 'failed').length;

  async function upload() {
    setUploadError(null);
    const { failed } = await queue.uploadAll(request.id);
    if (failed === 0) queue.setFiles([]);
    else setUploadError(`${failed} file${failed === 1 ? '' : 's'} did not upload. Press upload to try again.`);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = ClaimRequestInput.safeParse({ dischargedOn, finalBillAmount, note });
    if (!parsed.success) {
      setErrors(issuesByPath(parsed.error.issues));
      return;
    }
    setErrors({});
    requestClaim.mutate(parsed.data);
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-medium text-slate-700">Needed to start the claim</div>
        <ul className="mt-2 space-y-1.5">
          {CLAIM_REQUIRED_DOCUMENTS.map((t) => (
            <li key={t} className="flex items-center gap-2 text-sm">
              {present.has(t) ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4 text-slate-300" />}
              <span className={present.has(t) ? 'text-slate-900' : 'text-slate-600'}>{DOCUMENT_TYPE_LABEL[t]}</span>
              <span className="text-xs text-slate-400">{present.has(t) ? 'uploaded' : 'not uploaded yet'}</span>
            </li>
          ))}
        </ul>
      </div>

      <FilePicker
        kind="CLAIM"
        types={[...missing, ...(['DISCHARGE_SUMMARY', 'FINAL_BILL', 'INVESTIGATION_REPORT', 'OPERATIVE_NOTE', 'IMPLANT_INVOICE', 'IMPLANT_STICKER', 'PHARMACY_BILL', 'OTHER'] as const).filter((t) => !(missing as readonly string[]).includes(t))]}
        files={queue.files}
        onChange={queue.setFiles}
        disabled={queue.uploading}
      />
      {uploadError && <p className="text-sm text-red-700">{uploadError}</p>}
      {pending > 0 && (
        <Button onClick={upload} disabled={queue.uploading} variant="outline">
          {queue.uploading ? 'Uploading…' : `Upload ${pending} file${pending === 1 ? '' : 's'}`}
        </Button>
      )}

      <form onSubmit={submit} noValidate className="space-y-4 border-t border-slate-100 pt-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date of discharge" htmlFor="dischargedOn" error={errors.dischargedOn && 'Enter the discharge date'}>
            <TextInput id="dischargedOn" type="date" value={dischargedOn} onValue={setDischargedOn} error={errors.dischargedOn} />
          </Field>
          <Field label="Final bill amount" htmlFor="finalBillAmount" error={errors.finalBillAmount && 'Enter the amount on the final bill'}>
            <MoneyInput id="finalBillAmount" value={finalBillAmount} onValue={setFinalBillAmount} error={errors.finalBillAmount} />
          </Field>
          <Field label="Note for the claims team" htmlFor="claimNote" className="sm:col-span-2" optional>
            <TextArea id="claimNote" rows={2} value={note} onValue={setNote} />
          </Field>
        </div>
        {requestClaim.isError && (
          <p className="text-sm text-red-700">{requestClaim.error instanceof Error ? requestClaim.error.message : 'Could not send the claim request'}</p>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={missing.length > 0 || requestClaim.isPending}>
            {requestClaim.isPending ? 'Sending…' : 'Send for claim'}
          </Button>
          {missing.length > 0 && (
            <span className="text-xs text-slate-500">Upload the {missing.map((t) => DOCUMENT_TYPE_LABEL[t].toLowerCase()).join(' and ')} first.</span>
          )}
        </div>
      </form>
    </div>
  );
}
