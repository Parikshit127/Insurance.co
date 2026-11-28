'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useCaseDetail } from '@/features/cases/api/use-cases';
import { useCaseDocuments } from '@/features/documents/api/use-documents';
import { DischargePapersForm } from '@/features/claims/components/DischargePapersForm';
import { canSendDischargePapers } from '@/features/intake/status';
import { formatINR } from '@/lib/money';

export default function DischargePapersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: request, isLoading, error } = useCaseDetail(id);
  const { data: documents = [] } = useCaseDocuments(id);

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this case. <Link href="/hospital/cases" className="underline">Back to cases</Link>
      </div>
    );
  }
  if (isLoading || !request) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const blocked = request.claimRequestedAt
    ? 'The discharge papers for this case have already been sent.'
    : !canSendDischargePapers(request)
      ? 'This case is not at the discharge stage yet — the insurer has not decided the pre-auth.'
      : undefined;
  const cashless = request.intakeKind !== 'CLAIM' && request.state !== 'PREAUTH_REJECTED';

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/hospital/cases/${id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> {request.caseNumber}
      </Link>
      <div>
        <h2 className="text-xl font-bold text-slate-900">Send discharge papers — {request.patient.fullName}</h2>
        <p className="text-sm text-slate-500">
          {request.payer.name}
          {cashless && request.approvedAmount && <> · pre-auth approved for <span className="font-mono">{formatINR(request.approvedAmount)}</span></>}
        </p>
        <p className="mt-2 text-sm text-slate-600">
          {cashless
            ? 'We send these to the insurer for its final approval, and tell you what it will pay and what to collect from the patient before they leave.'
            : 'We build and file the claim from these.'}
        </p>
      </div>

      <DischargePapersForm
        caseId={id}
        documents={documents}
        approvedAmount={cashless ? request.approvedAmount : null}
        disabledReason={blocked}
        onDone={(caseId) => router.push(`/hospital/cases/${caseId}`)}
      />
    </div>
  );
}
