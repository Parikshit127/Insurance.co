'use client';

import React, { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, Loader2, RefreshCw, AlertTriangle } from 'lucide-react';
import { ClaimRequestInput, MAX_DOCUMENT_BYTES, UPLOAD_MIME_TYPES } from '@insurance-os/contracts';
import type { DocumentSummary, DocumentType } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Field, TextInput, MoneyInput, TextArea, FormSection, issuesByPath } from '@/components/shared/form-fields';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { uploadDocument } from '@/features/documents/api/use-documents';
import { invalidateCase } from '@/features/preauth/api/use-preauth';
import { sendDischargePapers } from '../api/use-claims';
import { formatINR, toPaise, fromPaise } from '@/lib/money';

type SlotType = 'DISCHARGE_SUMMARY' | 'FINAL_BILL';
interface Slot { file: File | null; status: 'empty' | 'chosen' | 'uploading' | 'done' | 'failed'; error?: string }

const SLOTS: { type: SlotType; label: string; hint: string }[] = [
  { type: 'DISCHARGE_SUMMARY', label: 'Discharge summary', hint: 'Signed by the treating doctor' },
  { type: 'FINAL_BILL', label: 'Final bill', hint: 'Itemised, with the break-up' },
];
const EXTRA_TYPES: DocumentType[] = ['INVESTIGATION_REPORT', 'OPERATIVE_NOTE', 'IMPLANT_INVOICE', 'IMPLANT_STICKER', 'PHARMACY_BILL', 'PRESCRIPTION', 'OTHER'];
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

function problemWith(file: File): string | null {
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) return 'Use a PDF, JPG, PNG or WebP file';
  if (file.size > MAX_DOCUMENT_BYTES) return 'Larger than 50 MB';
  if (file.size === 0) return 'The file is empty';
  return null;
}

function FileSlot({ label, hint, slot, alreadyOnCase, disabled, onChoose }: {
  label: string; hint: string; slot: Slot; alreadyOnCase: boolean; disabled: boolean; onChoose: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const done = slot.status === 'done' || (alreadyOnCase && !slot.file);

  return (
    <div className={`rounded-xl border-2 p-4 ${done ? 'border-emerald-300 bg-emerald-50' : slot.status === 'failed' ? 'border-red-300 bg-red-50' : slot.file ? 'border-blue-300 bg-blue-50' : 'border-dashed border-slate-300 bg-white'}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0">
          {slot.status === 'uploading' ? <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            : done ? <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            : slot.status === 'failed' ? <AlertTriangle className="h-5 w-5 text-red-600" />
            : <FileUp className="h-5 w-5 text-slate-400" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-slate-900">{label}</div>
          <div className="truncate text-xs text-slate-600">
            {slot.status === 'failed' ? slot.error
              : slot.file ? slot.file.name
              : alreadyOnCase ? 'Already uploaded on this case'
              : hint}
          </div>
        </div>
        <button
          type="button"
          disabled={disabled || slot.status === 'uploading'}
          onClick={() => input.current?.click()}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {slot.file || alreadyOnCase ? <><RefreshCw className="h-3 w-3" /> Replace</> : 'Choose file'}
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept={UPLOAD_MIME_TYPES.join(',')}
        className="hidden"
        aria-label={label}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onChoose(f); e.target.value = ''; }}
      />
    </div>
  );
}

/**
 * Everything the desk does at discharge, in one go: the two papers, the date,
 * the bill amount, one button. `caseId` is null when the claim is being raised
 * without a pre-auth — `createCase` then opens it on submit.
 *
 * A failed upload leaves what did succeed in place, so pressing the button
 * again only retries what is still missing and never opens a second case.
 */
export function DischargePapersForm({ caseId: existingCaseId, createCase, documents, approvedAmount, disabledReason, onDone }: {
  caseId: string | null;
  createCase?: () => Promise<string>;
  documents: DocumentSummary[];
  approvedAmount: string | null;
  disabledReason?: string;
  onDone: (caseId: string) => void;
}) {
  const queryClient = useQueryClient();
  const extras = useUploadQueue();
  const [caseId, setCaseId] = useState(existingCaseId);
  const [slots, setSlots] = useState<Record<SlotType, Slot>>({
    DISCHARGE_SUMMARY: { file: null, status: 'empty' },
    FINAL_BILL: { file: null, status: 'empty' },
  });
  const [dischargedOn, setDischargedOn] = useState(today());
  const [finalBillAmount, setFinalBillAmount] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const onCase = new Set(documents.filter((d) => d.scanState === 'CLEAN').map((d) => d.type));
  const has = (t: SlotType) => slots[t].status === 'done' || !!slots[t].file || onCase.has(t);
  const setSlot = (t: SlotType, patch: Partial<Slot>) => setSlots((prev) => ({ ...prev, [t]: { ...prev[t], ...patch } }));

  const bill = toPaise(finalBillAmount);
  const approved = toPaise(approvedAmount);
  const over = bill !== null && approved !== null && bill > approved ? bill - approved : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const parsed = ClaimRequestInput.safeParse({ dischargedOn, finalBillAmount, note });
    const fieldErrors = parsed.success ? {} : issuesByPath(parsed.error.issues);
    for (const s of SLOTS) if (!has(s.type)) fieldErrors[s.type] = `Add the ${s.label.toLowerCase()}`;
    if (bill === 0n) fieldErrors.finalBillAmount = 'Enter the amount on the final bill';
    setErrors(fieldErrors);
    if (!parsed.success || Object.keys(fieldErrors).length > 0) {
      setSubmitError('Some things are missing — they are marked above.');
      return;
    }

    setBusy(true);
    try {
      let id = caseId;
      if (!id) {
        if (!createCase) throw new Error('No case to send the papers on');
        id = await createCase();
        setCaseId(id);
      }

      let failed = 0;
      await Promise.all(
        SLOTS.map(async ({ type }) => {
          const slot = slots[type];
          if (!slot.file || slot.status === 'done') return;
          setSlot(type, { status: 'uploading', error: undefined });
          try {
            await uploadDocument(id!, slot.file, type);
            setSlot(type, { status: 'done' });
          } catch (err) {
            failed += 1;
            setSlot(type, { status: 'failed', error: err instanceof Error ? err.message : 'Upload failed' });
          }
        }),
      );
      failed += (await extras.uploadAll(id)).failed;
      if (failed > 0) {
        setSubmitError(`${failed} file${failed === 1 ? '' : 's'} did not upload. Press the button to try again — nothing already uploaded is lost.`);
        return;
      }

      await sendDischargePapers(id, parsed.data);
      invalidateCase(queryClient, id);
      onDone(id);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not send the discharge papers.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormSection number="1" title="The two papers we need">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SLOTS.map((s) => (
            <div key={s.type}>
              <FileSlot
                label={s.label}
                hint={s.hint}
                slot={slots[s.type]}
                alreadyOnCase={onCase.has(s.type)}
                disabled={busy}
                onChoose={(file) => {
                  const problem = problemWith(file);
                  if (problem) setSlot(s.type, { file: null, status: 'failed', error: `${file.name}: ${problem}` });
                  else setSlot(s.type, { file, status: 'chosen', error: undefined });
                }}
              />
              {errors[s.type] && <p className="mt-1 text-xs text-red-700">{errors[s.type]}</p>}
            </div>
          ))}
        </div>
      </FormSection>

      <FormSection number="2" title="Discharge details">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date of discharge" htmlFor="dischargedOn" error={errors.dischargedOn && 'Enter the discharge date'}>
            <TextInput id="dischargedOn" type="date" value={dischargedOn} onValue={setDischargedOn} error={errors.dischargedOn} disabled={busy} />
          </Field>
          <Field label="Final bill amount" htmlFor="finalBillAmount" error={errors.finalBillAmount && 'Enter the amount on the final bill'}>
            <MoneyInput id="finalBillAmount" value={finalBillAmount} onValue={setFinalBillAmount} error={errors.finalBillAmount} disabled={busy} />
          </Field>
        </div>
        {approved !== null && bill !== null && bill > 0n && (
          <div className={`mt-4 rounded-lg px-4 py-3 text-sm ${over ? 'border border-amber-300 bg-amber-50 text-amber-950' : 'bg-slate-50 text-slate-700'}`}>
            {over ? (
              <>
                <strong>The bill is {formatINR(fromPaise(over))} above the pre-auth approval of {formatINR(approvedAmount)}.</strong>{' '}
                The insurer may not pay the difference. We will ask for it in the final approval and tell you what the patient has to pay.
              </>
            ) : (
              <>The bill is within the pre-auth approval of {formatINR(approvedAmount)}.</>
            )}
          </div>
        )}
        <Field label="Anything we should know" htmlFor="dischargeNote" className="mt-4" optional>
          <TextArea id="dischargeNote" rows={2} value={note} onValue={setNote} disabled={busy} />
        </Field>
      </FormSection>

      <FormSection number="3" title="Other documents" description="Investigation reports, implant invoices and stickers, pharmacy bills. Optional, but they prevent queries.">
        <FilePicker kind="CLAIM" types={EXTRA_TYPES} files={extras.files} onChange={extras.setFiles} disabled={busy} />
      </FormSection>

      {submitError && <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{submitError}</p>}
      {disabledReason && <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">{disabledReason}</p>}

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={busy || !!disabledReason}>
          {busy ? 'Sending…' : 'Send to claims team'}
        </Button>
      </div>
    </form>
  );
}
