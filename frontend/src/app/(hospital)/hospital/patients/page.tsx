'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Search, UserPlus, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePatients } from '@/features/patients/api/use-patients';
import { ageFrom } from '@/features/intake/status';

export default function PatientsPage() {
  const [search, setSearch] = useState('');
  const { data: patients = [], isLoading, error } = usePatients(search);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Patients</h2>
          <p className="text-sm text-slate-500">Insured patients registered at this desk.</p>
        </div>
        <Link href="/hospital/patients/new"><Button><UserPlus className="mr-1.5 h-4 w-4" /> Register patient</Button></Link>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, UHID, phone or card number"
          aria-label="Search patients"
          className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">Could not load patients. Reload the page.</div>}
      {isLoading && <div className="py-10 text-center text-sm text-slate-400">Loading…</div>}

      {!isLoading && !error && patients.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">{search ? `No patient matches “${search}”.` : 'No patients registered yet.'}</p>
          <Link href="/hospital/patients/new"><Button size="sm" className="mt-3">Register a patient</Button></Link>
        </div>
      )}

      {patients.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {patients.map((p) => (
            <li key={p.id}>
              <Link href={`/hospital/patients/${p.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
                  {p.fullName.trim().charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-slate-900">{p.fullName}</div>
                  <div className="truncate text-xs text-slate-500">
                    <span className="font-mono">{p.uhid}</span>
                    {[p.gender && p.gender.charAt(0) + p.gender.slice(1).toLowerCase(), ageFrom(p.dateOfBirth), p.phone].filter(Boolean).map((x) => ` · ${x}`)}
                  </div>
                </div>
                <div className="hidden min-w-0 text-right sm:block">
                  <div className="truncate text-sm text-slate-700">{p.payerName ?? 'No insurance on file'}</div>
                  <div className="truncate font-mono text-xs text-slate-500">{p.policyNumber}</div>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-500">{p.caseCount} case{p.caseCount === 1 ? '' : 's'}</div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
