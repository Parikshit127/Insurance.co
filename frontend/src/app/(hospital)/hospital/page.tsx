'use client';

import React from 'react';
import Link from 'next/link';
import { UserPlus, ArrowRight, CircleCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatTile, BarList } from '@/components/shared/StatTile';
import { useCases, usePortfolioSummary } from '@/features/cases/api/use-cases';
import { HospitalCaseTable } from '@/features/cases/components/HospitalCaseTable';
import { STAGE_LABEL, nextStep } from '@/features/intake/status';
import { formatINR } from '@/lib/money';

export default function HospitalDashboardPage() {
  const summary = usePortfolioSummary();
  const recent = useCases();

  const s = summary.data;
  const stage = (key: string) => s?.byStage.find((x) => x.stage === key);
  // Queries to answer first, then patients whose discharge papers are due. A case in both lists appears once.
  const yourTurn = s ? [...s.actionNeeded, ...s.awaitingDischarge.filter((c) => !s.actionNeeded.some((a) => a.id === c.id))] : [];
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

      {s && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <header className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <h3 className="text-sm font-semibold text-slate-900">Your turn</h3>
            <span className="text-xs text-slate-500">{yourTurn.length === 0 ? 'Nothing waiting on you' : `${yourTurn.length} case${yourTurn.length === 1 ? '' : 's'}`}</span>
          </header>
          {yourTurn.length === 0 ? (
            <p className="flex items-center gap-2 px-5 py-6 text-sm text-slate-600">
              <CircleCheck className="h-5 w-5 text-emerald-600" /> Every case is with us or with the insurer. Nothing needs you right now.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {yourTurn.map((c) => {
                const step = nextStep(c);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">{step.title}</div>
                      <div className="truncate text-xs text-slate-500">
                        {c.patient.fullName} · <span className="font-mono">{c.caseNumber}</span> · {c.payer.name}
                      </div>
                    </div>
                    {step.action && (
                      <Link href={step.action.href} className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
                        {step.action.label} <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Total cases" value={s ? s.totals.count : '—'} note="All time" href="/hospital/cases" />
        <StatTile label="Pre-auth in progress" value={s ? inProgress : '—'} note="With us or with the insurer" />
        <StatTile
          label="Approved by insurers"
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
