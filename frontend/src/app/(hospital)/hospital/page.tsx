'use client';

import React from 'react';
import Link from 'next/link';
import { UserPlus, ChevronRight, MessageCircleQuestion } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatTile, BarList } from '@/components/shared/StatTile';
import { useCases, usePortfolioSummary } from '@/features/cases/api/use-cases';
import { HospitalCaseTable } from '@/features/cases/components/HospitalCaseTable';
import { STAGE_LABEL } from '@/features/intake/status';
import { formatINR } from '@/lib/money';

export default function HospitalDashboardPage() {
  const summary = usePortfolioSummary();
  const recent = useCases();

  const s = summary.data;
  const stage = (key: string) => s?.byStage.find((x) => x.stage === key);
  const inProgress = (stage('RECEIVED')?.count ?? 0) + (stage('PREAUTH_IN_PROGRESS')?.count ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Insurance desk</h2>
          <p className="text-sm text-slate-500">Every cashless case at this hospital, and what needs you now.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/hospital/patients"><Button variant="outline">Find a patient</Button></Link>
          <Link href="/hospital/patients/new"><Button><UserPlus className="mr-1.5 h-4 w-4" /> Register patient</Button></Link>
        </div>
      </div>

      {summary.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Could not load the summary. Check your connection and reload the page.
        </div>
      )}

      {s && s.actionNeeded.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50">
          <header className="flex items-center gap-2 border-b border-amber-200 px-4 py-2.5 text-sm font-semibold text-amber-900">
            <MessageCircleQuestion className="h-4 w-4" />
            {s.openQueries} quer{s.openQueries === 1 ? 'y is' : 'ies are'} waiting for your answer
          </header>
          <ul className="divide-y divide-amber-200">
            {s.actionNeeded.map((c) => (
              <li key={c.id}>
                <Link href={`/hospital/cases/${c.id}#queries`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-amber-100">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium text-slate-900">{c.patient.fullName}</span>
                    <span className="ml-2 font-mono text-xs text-slate-600">{c.caseNumber}</span>
                    <span className="ml-2 text-xs text-slate-600">{c.payer.name}</span>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-amber-900">Answer now</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-amber-700" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Total cases" value={s ? s.totals.count : '—'} note="All time" href="/hospital/cases" />
        <StatTile label="Pre-auth in progress" value={s ? inProgress : '—'} note="With us or with the insurer" />
        <StatTile
          label="Pre-auth approved"
          value={s ? formatINR(s.totals.approved) : '—'}
          note={s ? `${formatINR(s.totals.requested)} requested across all cases` : undefined}
        />
        <StatTile
          label="Claims in progress"
          value={s ? (stage('CLAIM_IN_PROGRESS')?.count ?? 0) : '—'}
          note={s ? `${stage('SETTLED')?.count ?? 0} settled · ${formatINR(s.totals.settled)} received` : undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-900">Cases by stage</h3>
          {s ? (
            <BarList rows={s.byStage.map((x) => ({ key: x.stage, label: STAGE_LABEL[x.stage], value: x.count }))} emptyText="No cases yet." />
          ) : (
            <p className="text-sm text-slate-400">Loading…</p>
          )}
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-900">Cases by insurer / TPA</h3>
          {s ? (
            <BarList rows={s.byPayer.map((x) => ({ key: x.payerId, label: x.payerName, value: x.count }))} emptyText="No cases yet." />
          ) : (
            <p className="text-sm text-slate-400">Loading…</p>
          )}
        </section>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-700">Recent cases</h3>
          <Link href="/hospital/cases" className="text-xs font-medium text-blue-700 hover:underline">All cases</Link>
        </div>
        {recent.isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading…</div>
        ) : (
          <HospitalCaseTable
            cases={(recent.data ?? []).slice(0, 8)}
            emptyText="No cases yet. Register a patient, then raise a pre-auth from their profile."
          />
        )}
      </section>
    </div>
  );
}
