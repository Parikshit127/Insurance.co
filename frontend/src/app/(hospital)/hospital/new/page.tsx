'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import type { IntakeKind } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { usePayers, useCreateIntake } from '@/features/intake/api/use-intake';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';

const INPUT = 'w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

function NewRequestForm() {
  const router = useRouter();
  const params = useSearchParams();
  const kind: IntakeKind = params.get('kind') === 'CLAIM' ? 'CLAIM' : 'PREAUTH';

  const payers = usePayers();
  const createIntake = useCreateIntake();
  const queue = useUploadQueue();

  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [payerId, setPayerId] = useState('');
  const [note, setNote] = useState('');
  // Once the case exists, a retry must add to it — never open a second one.
  const [caseId, setCaseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = createIntake.isPending || queue.uploading;
  const canSubmit = patientName.trim().length >= 2 && !!payerId && queue.files.length > 0 && !busy;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    let id = caseId;
    if (!id) {
      try {
        const created = await createIntake.mutateAsync({
          kind,
          patientName: patientName.trim(),
          patientPhone: patientPhone.trim() || undefined,
          payerId,
          mode: 'CASHLESS',
          note: note.trim() || undefined,
        });
        id = created.id;
        setCaseId(id);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not create the request');
        return;
      }
    }

    const failed = await queue.uploadAll(id);
    if (failed === 0) {
      router.push(`/hospital/requests/${id}`);
    } else {
      setError(`The request was created, but ${failed} file${failed === 1 ? '' : 's'} did not upload. Press the button to try those again.`);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-xl mx-auto space-y-5">
      <Link href="/hospital" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <div>
        <h2 className="text-xl font-bold text-slate-900">{kind === 'CLAIM' ? 'New claim' : 'New pre-auth request'}</h2>
        <p className="text-sm text-slate-500">
          Tell us who the patient is and upload the documents. We read everything else from them.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="space-y-1.5">
          <label htmlFor="patientName" className="text-sm font-medium text-slate-700">Patient name</label>
          <input id="patientName" required value={patientName} disabled={!!caseId}
            onChange={(e) => setPatientName(e.target.value)} className={INPUT} autoComplete="off" />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="payer" className="text-sm font-medium text-slate-700">Insurer or TPA on the card</label>
          <select id="payer" required value={payerId} disabled={!!caseId || payers.isLoading}
            onChange={(e) => setPayerId(e.target.value)} className={INPUT}>
            <option value="">{payers.isLoading ? 'Loading…' : 'Select'}</option>
            {payers.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {payers.isError && <p className="text-xs text-red-700">Could not load the insurer list. Reload the page.</p>}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="patientPhone" className="text-sm font-medium text-slate-700">
            Patient or attendant phone <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input id="patientPhone" type="tel" inputMode="tel" value={patientPhone} disabled={!!caseId}
            onChange={(e) => setPatientPhone(e.target.value)} className={INPUT} />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="note" className="text-sm font-medium text-slate-700">
            Anything we should know <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <textarea id="note" rows={2} value={note} disabled={!!caseId}
            onChange={(e) => setNote(e.target.value)} className={INPUT} />
        </div>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-700">Documents</h3>
        <FilePicker kind={kind} files={queue.files} onChange={queue.setFiles} disabled={busy} />
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</div>
      )}

      <Button type="submit" disabled={!canSubmit} className="w-full bg-blue-600 hover:bg-blue-700">
        {createIntake.isPending ? 'Creating request…' : queue.uploading ? 'Uploading…' : caseId ? 'Retry failed uploads' : 'Send to claims team'}
      </Button>
      {queue.files.length === 0 && (
        <p className="text-center text-xs text-slate-400">Add at least one document to send the request.</p>
      )}
    </form>
  );
}

export default function NewRequestPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-slate-400">Loading…</div>}>
      <NewRequestForm />
    </Suspense>
  );
}
