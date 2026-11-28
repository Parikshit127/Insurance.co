'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Field, Select, FormSection } from '@/components/shared/form-fields';
import { usePatient } from '@/features/patients/api/use-patients';
import { DischargePapersForm } from '@/features/claims/components/DischargePapersForm';
import { openClaimCase } from '@/features/claims/api/use-claims';

export default function NewDirectClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: patientId } = use(params);
  const router = useRouter();
  const { data: patient, isLoading, error } = usePatient(patientId);
  const [insuranceId, setInsuranceId] = useState('');
  const [mode, setMode] = useState<'CASHLESS' | 'REIMBURSEMENT'>('REIMBURSEMENT');

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this patient. <Link href="/hospital/patients" className="underline">Back to patients</Link>
      </div>
    );
  }
  if (isLoading || !patient) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const chosen = insuranceId || patient.insurance[0]?.id || '';
  const insurance = patient.insurance.find((i) => i.id === chosen);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href={`/hospital/patients/${patient.id}`} className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> {patient.fullName}
      </Link>
      <div>
        <h2 className="text-xl font-bold text-slate-900">New claim without a pre-auth — {patient.fullName}</h2>
        <p className="text-sm text-slate-600">
          For a stay where no cashless approval was taken. If a pre-auth was raised here, open that case instead and send the discharge papers from it.
        </p>
      </div>

      <FormSection title="Claim under">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Insurance" htmlFor="claimInsurance">
            <Select id="claimInsurance" value={chosen} onValue={setInsuranceId}>
              {patient.insurance.map((i) => <option key={i.id} value={i.id}>{i.payer.name} — {i.policyNumber}</option>)}
            </Select>
          </Field>
          <Field label="Who has paid the hospital bill?" htmlFor="claimMode">
            <Select id="claimMode" value={mode} onValue={(v) => setMode(v as 'CASHLESS' | 'REIMBURSEMENT')}>
              <option value="REIMBURSEMENT">The patient — claim a reimbursement</option>
              <option value="CASHLESS">Nobody yet — the insurer should pay the hospital</option>
            </Select>
          </Field>
        </div>
      </FormSection>

      <DischargePapersForm
        caseId={null}
        createCase={async () => (await openClaimCase(patient.id, { insuranceId: chosen, mode })).id}
        documents={[]}
        approvedAmount={null}
        disabledReason={insurance ? undefined : 'This patient has no insurance on file, so a claim cannot be raised.'}
        onDone={(caseId) => router.push(`/hospital/cases/${caseId}`)}
      />
    </div>
  );
}
