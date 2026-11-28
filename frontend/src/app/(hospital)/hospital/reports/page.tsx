'use client';

import React from 'react';
import { Download } from 'lucide-react';
import type { CaseTotals } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { StatTile, BarList } from '@/components/shared/StatTile';
import { usePortfolioSummary, useCaseSearch } from '@/features/cases/api/use-cases';
import { downloadCasesCsv } from '@/features/cases/export-csv';
import { STAGE_LABEL, formatDateTime } from '@/features/intake/status';
import { formatINR, percentOf } from '@/lib/money';

const monthLabel = (ym: string) =>
  new Date(`${ym}-15T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', month: 'short', year: 'numeric' });

function TotalsTable({ caption, firstColumn, rows }: { caption: string; firstColumn: string; rows: ({ key: string; label: string } & CaseTotals)[] }) {
  return (
    <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="border-b border-slate-100 px-5 py-3 text-left text-sm font-semibold text-slate-900">{caption}</caption>
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium text-slate-500">
            <th className="px-5 py-2.5">{firstColumn}</th>
            <th className="px-4 py-2.5 text-right">Cases</th>
            <th className="px-4 py-2.5 text-right">Requested</th>
            <th className="px-4 py-2.5 text-right">Approved</th>
            <th className="px-4 py-2.5 text-right">Approved %</th>
            <th className="px-4 py-2.5 text-right">Final bills</th>
            <th className="px-5 py-2.5 text-right">Settled</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 && <tr><td colSpan={7} className="px-5 py-6 text-center text-slate-400">No cases yet.</td></tr>}
          {rows.map((r) => {
            const pct = percentOf(r.approved, r.requested);
            return (
              <tr key={r.key}>
                <td className="px-5 py-2.5 text-slate-900">{r.label}</td>
                <td className="px-4 py-2.5 text-right font-mono">{r.count}</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatINR(r.requested)}</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatINR(r.approved)}</td>
                <td className="px-4 py-2.5 text-right font-mono">{pct === null ? '—' : `${pct}%`}</td>
                <td className="px-4 py-2.5 text-right font-mono">{formatINR(r.billed)}</td>
                <td className="px-5 py-2.5 text-right font-mono">{formatINR(r.settled)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export default function HospitalReportsPage() {
  const { data: s, isLoading, error } = usePortfolioSummary();
  const all = useCaseSearch('');

  if (error) return <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">Could not load reports. Reload the page.</div>;
  if (isLoading || !s) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const gap = percentOf(s.totals.settled, s.totals.billed);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Reports</h2>
          <p className="text-sm text-slate-500">All cases at this hospital · figures as of {formatDateTime(s.generatedAt)}</p>
        </div>
        <Button
          variant="outline"
          disabled={!all.data || all.data.length === 0}
          onClick={() => downloadCasesCsv(all.data ?? [], `case-register-${new Date().toISOString().slice(0, 10)}.csv`)}
        >
          <Download className="mr-1.5 h-4 w-4" /> Download case register (CSV)
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatTile label="Cases" value={s.totals.count} />
        <StatTile label="Requested" value={formatINR(s.totals.requested)} />
        <StatTile label="Approved" value={formatINR(s.totals.approved)}  />
        <StatTile label="Final bills sent for claim" value={formatINR(s.totals.billed)} />
        <StatTile label="Settled" value={formatINR(s.totals.settled)} note={gap === null ? undefined : `${gap}% of final bills`} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="mb-4 text-sm font-semibold text-slate-900">Cases opened per month, last six months</h3>
        <BarList rows={s.byMonth.map((m) => ({ key: m.month, label: monthLabel(m.month), value: m.count }))} emptyText="No cases opened in the last six months." />
      </section>

      <p className="text-xs text-slate-500">
        “Requested” counts every case, including those the insurer has not decided yet, so “Approved %” rises as decisions come in.
      </p>

      <TotalsTable caption="By stage" firstColumn="Stage" rows={s.byStage.map((x) => ({ key: x.stage, label: STAGE_LABEL[x.stage], ...x }))} />
      <TotalsTable caption="By insurer / TPA" firstColumn="Insurer / TPA" rows={s.byPayer.map((x) => ({ key: x.payerId, label: x.payerName, ...x }))} />
      <TotalsTable caption="By month opened" firstColumn="Month" rows={[...s.byMonth].reverse().map((x) => ({ key: x.month, label: monthLabel(x.month), ...x }))} />
    </div>
  );
}
