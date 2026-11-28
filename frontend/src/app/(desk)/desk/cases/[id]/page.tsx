'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MoneyCell } from '@/components/shared/MoneyCell';
import { useCaseDetail, useCaseTimeline } from '@/features/cases/api/use-cases';
import { useEligibilityChecks } from '@/features/eligibility/api/use-eligibility';
import { usePreAuths } from '@/features/preauth/api/use-preauth';
import { EligibilityForm } from '@/features/eligibility/components/EligibilityForm';
import { PreAuthComposer } from '@/features/preauth/components/PreAuthComposer';
import { useCaseDocuments } from '@/features/documents/api/use-documents';
import { DocumentList } from '@/features/documents/components/DocumentList';
import { OpsCasePanel } from '@/features/cases/components/OpsCasePanel';

export default function CaseWorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: caseDetail, isLoading } = useCaseDetail(id);
  const { data: timeline = [] } = useCaseTimeline(id);
  const { data: eligibilityChecks = [] } = useEligibilityChecks(id);
  const { data: preAuths = [] } = usePreAuths(id);
  const { data: documents = [] } = useCaseDocuments(id);

  if (isLoading || !caseDetail) {
    return <div className="text-center py-16 text-slate-400">Loading case…</div>;
  }

  return (
    <div className="space-y-4">
      <Link href="/desk" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Back to work queue
      </Link>

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 font-mono">{caseDetail.caseNumber}</h2>
          <p className="text-sm text-slate-500">
            {caseDetail.patient.fullName} · {caseDetail.patient.uhid} · {caseDetail.facility.name}
          </p>
        </div>
        <Badge>{caseDetail.state.replace(/_/g, ' ')}</Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Left: case facts & coverage */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Case facts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <Fact label="Hospital" value={caseDetail.facility.name} />
            <Fact label="Payer" value={`${caseDetail.payer.name} (${caseDetail.payer.type})`} />
            <Fact label="Mode" value={caseDetail.mode} />
            <Fact label="Opened" value={new Date(caseDetail.openedAt).toLocaleString('en-IN')} />
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Claimed</span>
              <MoneyCell amount={caseDetail.claimedAmount} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Approved</span>
              <MoneyCell amount={caseDetail.approvedAmount} className="text-emerald-700" />
            </div>
          </CardContent>
        </Card>

        {/* Centre: current-stage action */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-sm">
              {caseDetail.state === 'REGISTERED' && 'Eligibility check'}
              {caseDetail.state === 'ELIGIBILITY_VERIFIED' && 'Pre-authorization composer'}
              {caseDetail.state === 'INTAKE_RECEIVED' && 'New upload from hospital'}
              {!['INTAKE_RECEIVED', 'REGISTERED', 'ELIGIBILITY_VERIFIED'].includes(caseDetail.state) && (caseDetail.intakeKind ? 'Case workspace' : 'No action pending')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {caseDetail.state === 'REGISTERED' && <EligibilityForm caseId={id} />}
            {caseDetail.state === 'ELIGIBILITY_VERIFIED' && <PreAuthComposer caseId={id} />}
            {caseDetail.state === 'INTAKE_RECEIVED' && (
              <p className="text-sm text-slate-500 mb-4">
                The hospital has sent a {caseDetail.intakeKind === 'CLAIM' ? 'claim' : 'pre-auth request'}. Review it
                below, then record it as sent to the insurer.
              </p>
            )}
            {caseDetail.intakeKind && <OpsCasePanel caseDetail={caseDetail} />}
            {!caseDetail.intakeKind && !['INTAKE_RECEIVED', 'REGISTERED', 'ELIGIBILITY_VERIFIED'].includes(caseDetail.state) && (
              <p className="text-sm text-slate-500">
                This case is in <strong>{caseDetail.state.replace(/_/g, ' ')}</strong>. Composers for later stages
                (enhancement, discharge readiness, claim assembly) aren&apos;t built yet.
              </p>
            )}

            {eligibilityChecks.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Eligibility history</h4>
                {eligibilityChecks.map((e) => (
                  <div key={e.id} className="text-sm flex items-center justify-between">
                    <span className={e.isEligible ? 'text-emerald-700' : 'text-red-700'}>
                      {e.isEligible ? 'Eligible' : 'Not eligible'}
                    </span>
                    <span className="text-xs text-slate-400">{new Date(e.requestedAt).toLocaleDateString('en-IN')}</span>
                  </div>
                ))}
              </div>
            )}

            {preAuths.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pre-authorizations</h4>
                {preAuths.map((p) => (
                  <div key={p.id} className="text-sm flex items-center justify-between">
                    <span className="font-mono text-slate-700">{p.referenceNo}</span>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">{p.state}</Badge>
                      <MoneyCell amount={p.requestedAmount} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: documents & timeline */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Documents</CardTitle>
          </CardHeader>
          <CardContent>
            <DocumentList documents={documents} />
          </CardContent>
          <CardHeader>
            <CardTitle className="text-sm">Timeline</CardTitle>
          </CardHeader>
          <CardContent>
            {timeline.length === 0 ? (
              <p className="text-sm text-slate-400">No events yet.</p>
            ) : (
              <ol className="space-y-3">
                {timeline.map((event) => (
                  <li key={event.id} className="text-sm border-l-2 border-slate-200 pl-3">
                    <div className="font-medium text-slate-800">{event.type.replace(/_/g, ' ')}</div>
                    <div className="text-xs text-slate-400">{new Date(event.occurredAt).toLocaleString('en-IN')}</div>
                    {event.reason && <div className="text-xs text-slate-500 mt-0.5">{event.reason}</div>}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="text-slate-800 font-medium">{value}</span>
    </div>
  );
}
