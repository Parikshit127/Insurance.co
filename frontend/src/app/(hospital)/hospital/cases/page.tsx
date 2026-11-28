'use client';

import React, { useMemo, useState } from 'react';
import { Search, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCaseSearch } from '@/features/cases/api/use-cases';
import { HospitalCaseTable } from '@/features/cases/components/HospitalCaseTable';
import { downloadCasesCsv } from '@/features/cases/export-csv';
import { caseStep } from '@/features/intake/status';

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTION', label: 'Needs your answer' },
  { key: 'PREAUTH', label: 'Pre-auth stage' },
  { key: 'CLAIM', label: 'Claim stage' },
  { key: 'PAID', label: 'Paid' },
] as const;
type FilterKey = (typeof FILTERS)[number]['key'];

export default function HospitalCasesPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('ALL');
  const { data: cases = [], isLoading, error } = useCaseSearch(search);

  const shown = useMemo(
    () =>
      cases.filter((c) => {
        const step = caseStep(c.state, !!c.claimRequestedAt).index;
        if (filter === 'ACTION') return c.openQueryCount > 0;
        if (filter === 'PREAUTH') return step <= 2;
        if (filter === 'CLAIM') return step === 3 || step === 4;
        if (filter === 'PAID') return step === 5;
        return true;
      }),
    [cases, filter],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Cases</h2>
          <p className="text-sm text-slate-500">Every pre-auth and claim raised from this hospital.</p>
        </div>
        <Button variant="outline" disabled={shown.length === 0} onClick={() => downloadCasesCsv(shown, `cases-${new Date().toISOString().slice(0, 10)}.csv`)}>
          <Download className="mr-1.5 h-4 w-4" /> Export {shown.length} to CSV
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient, UHID or case number"
            aria-label="Search cases"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter cases">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                filter === f.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">Could not load cases. Reload the page.</div>}
      {isLoading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading…</div>
      ) : (
        <>
          <HospitalCaseTable cases={shown} emptyText={search || filter !== 'ALL' ? 'No case matches this search and filter.' : 'No cases yet.'} />
          {cases.length === 200 && <p className="text-xs text-slate-500">Showing the 200 most recent matches. Search to narrow down.</p>}
        </>
      )}
    </div>
  );
}
