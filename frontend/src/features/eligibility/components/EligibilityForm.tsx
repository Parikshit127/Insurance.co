'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useRecordEligibilityCheck } from '../api/use-eligibility';

export function EligibilityForm({ caseId }: { caseId: string }) {
  const [isEligible, setIsEligible] = useState<boolean | null>(null);
  const [expectedCoverageMax, setExpectedCoverageMax] = useState('');
  const [notes, setNotes] = useState('');
  const record = useRecordEligibilityCheck(caseId);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isEligible === null) return;
    record.mutate({
      isEligible,
      expectedCoverageMax: expectedCoverageMax || undefined,
      warnings: [],
      notes: notes || undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-500">
        Record what you found checking the payer portal or calling them — there is no live payer
        integration in this build yet.
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setIsEligible(true)}
          className={`flex-1 px-3 py-2 rounded-md text-sm font-medium border transition-colors ${
            isEligible === true ? 'bg-emerald-600 text-white border-emerald-600' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Eligible
        </button>
        <button
          type="button"
          onClick={() => setIsEligible(false)}
          className={`flex-1 px-3 py-2 rounded-md text-sm font-medium border transition-colors ${
            isEligible === false ? 'bg-red-600 text-white border-red-600' : 'border-slate-300 text-slate-700 hover:bg-slate-50'
          }`}
        >
          Not eligible
        </button>
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-slate-700">Expected coverage (max, ₹)</label>
        <input
          type="number"
          step="0.01"
          value={expectedCoverageMax}
          onChange={(e) => setExpectedCoverageMax(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="500000.00"
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium text-slate-700">Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {record.isError && (
        <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
          {record.error instanceof Error ? record.error.message : 'Could not record eligibility check'}
        </div>
      )}

      <Button type="submit" disabled={isEligible === null || record.isPending} className="w-full">
        {record.isPending ? 'Saving…' : 'Record eligibility check'}
      </Button>
    </form>
  );
}
