'use client';

import React from 'react';
import Link from 'next/link';
import { Plus, ChevronRight, FileCheck2, Receipt } from 'lucide-react';
import { useCases } from '@/features/cases/api/use-cases';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HOSPITAL_STATUS } from '@/features/intake/status';

export default function HospitalHomePage() {
  const { data: cases = [], isLoading, error } = useCases();

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Link href="/hospital/new?kind=PREAUTH" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 transition-colors">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600"><FileCheck2 className="w-5 h-5" /></div>
            <div>
              <div className="font-semibold text-slate-900">New pre-auth request</div>
              <div className="text-xs text-slate-500">Upload the form and the patient&apos;s card</div>
            </div>
          </div>
        </Link>
        <Link href="/hospital/new?kind=CLAIM" className="rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 transition-colors">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600"><Receipt className="w-5 h-5" /></div>
            <div>
              <div className="font-semibold text-slate-900">New claim</div>
              <div className="text-xs text-slate-500">Upload the final bill and discharge summary</div>
            </div>
          </div>
        </Link>
      </div>

      <div>
        <h2 className="text-sm font-semibold text-slate-700 mb-2">Your requests</h2>

        {isLoading && <div className="py-10 text-center text-sm text-slate-400">Loading…</div>}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            Could not load your requests. Check your connection and reload.
          </div>
        )}

        {!isLoading && !error && cases.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">No requests yet.</p>
            <Link href="/hospital/new?kind=PREAUTH">
              <Button size="sm" className="mt-3"><Plus className="w-4 h-4 mr-1" /> Start a pre-auth request</Button>
            </Link>
          </div>
        )}

        {cases.length > 0 && (
          <ul className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {cases.map((c) => {
              const status = HOSPITAL_STATUS[c.state];
              return (
                <li key={c.id}>
                  <Link href={`/hospital/requests/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">{c.patient.fullName}</div>
                      <div className="text-xs text-slate-500 truncate">
                        <span className="font-mono">{c.caseNumber}</span> · {c.payer.name}
                        {c.intakeKind && ` · ${c.intakeKind === 'CLAIM' ? 'Claim' : 'Pre-auth'}`}
                      </div>
                    </div>
                    <Badge variant={status.tone} className="shrink-0">{status.label}</Badge>
                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
