'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { ArrowLeft, FilePlus2, ShieldCheck, Receipt } from 'lucide-react';
import { NextStepBanner } from '@/features/cases/components/NextStepBanner';
import { nextStep } from '@/features/intake/status';
import { Button } from '@/components/ui/button';
import { usePatient } from '@/features/patients/api/use-patients';
import { HospitalCaseTable } from '@/features/cases/components/HospitalCaseTable';
import { ageFrom, formatDate, formatDateOnly } from '@/features/intake/status';
import { RELATIONSHIP_LABEL } from '@/features/preauth/labels';
import { formatINR } from '@/lib/money';

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{value || '—'}</dd>
    </div>
  );
}

export default function PatientProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: patient, isLoading, error } = usePatient(id);

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this patient. <Link href="/hospital/patients" className="underline">Back to patients</Link>
      </div>
    );
  }
  if (isLoading || !patient) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const gender = patient.gender ? patient.gender.charAt(0) + patient.gender.slice(1).toLowerCase() : null;
  const yourTurn = patient.cases.filter((c) => nextStep(c).tone === 'action');
  const open = patient.cases.filter((c) => !['CLOSED', 'CANCELLED', 'WRITTEN_OFF', 'RECONCILED'].includes(c.state));

  return (
    <div className="space-y-5">
      <Link href="/hospital/patients" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Patients
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-lg font-semibold text-blue-700">
            {patient.fullName.trim().charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">{patient.fullName}</h2>
            <p className="text-sm text-slate-500">
              <span className="font-mono">{patient.uhid}</span>
              {[gender, ageFrom(patient.dateOfBirth)].filter(Boolean).map((x) => ` · ${x}`)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/hospital/patients/${patient.id}/claim/new`}>
            <Button variant="outline"><Receipt className="mr-1.5 h-4 w-4" /> Claim without pre-auth</Button>
          </Link>
          <Link href={`/hospital/patients/${patient.id}/preauth/new`}>
            <Button><FilePlus2 className="mr-1.5 h-4 w-4" /> New pre-auth request</Button>
          </Link>
        </div>
      </div>

      {yourTurn.map((c) => (
        <div key={c.id}>
          <div className="mb-1 font-mono text-xs text-slate-500">{c.caseNumber}</div>
          <NextStepBanner request={c} />
        </div>
      ))}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">Patient details</h3>
          <dl className="grid grid-cols-2 gap-4">
            <Detail label="Date of birth" value={patient.dateOfBirth && formatDateOnly(patient.dateOfBirth)} />
            <Detail label="Mobile" value={patient.phone} />
            <Detail label="Email" value={patient.email} />
            <Detail label="Registered on" value={formatDate(patient.createdAt)} />
            <div className="col-span-2"><Detail label="Address" value={patient.address} /></div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-blue-600" /> Insurance
          </h3>
          {patient.insurance.length === 0 ? (
            <p className="text-sm text-slate-500">No insurance on file for this patient.</p>
          ) : (
            patient.insurance.map((ins) => (
              <dl key={ins.id} className="grid grid-cols-2 gap-4">
                <div className="col-span-2"><Detail label="Insurer / TPA" value={ins.payer.name} /></div>
                <Detail label="Policy number" value={<span className="font-mono">{ins.policyNumber}</span>} />
                <Detail label="Member / card ID" value={<span className="font-mono">{ins.memberId}</span>} />
                <Detail label="Policy holder" value={ins.holderName} />
                <Detail label="Relationship" value={ins.relationship && (RELATIONSHIP_LABEL[ins.relationship] ?? ins.relationship)} />
                <Detail label="Sum insured" value={ins.sumInsured && <span className="font-mono">{formatINR(ins.sumInsured)}</span>} />
                <Detail label="Corporate" value={ins.corporateName} />
              </dl>
            ))
          )}
        </section>
      </div>

      <section>
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-semibold text-slate-700">Cases</h3>
          <span className="text-xs text-slate-500">{patient.cases.length} total · {open.length} open</span>
        </div>
        <HospitalCaseTable
          cases={patient.cases}
          showPatient={false}
          emptyText="No pre-auth or claim raised for this patient yet. Use “New pre-auth request” above to start one."
        />
      </section>
    </div>
  );
}
