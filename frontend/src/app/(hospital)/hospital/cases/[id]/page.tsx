'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronDown } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCaseDetail, useCaseTimeline } from '@/features/cases/api/use-cases';
import { StageTracker } from '@/features/cases/components/StageTracker';
import { HospitalTimeline } from '@/features/cases/components/HospitalTimeline';
import { useCaseDocuments } from '@/features/documents/api/use-documents';
import { DocumentList } from '@/features/documents/components/DocumentList';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { usePreAuthDetail } from '@/features/preauth/api/use-preauth';
import { PreAuthFormView } from '@/features/preauth/components/PreAuthFormView';
import { DECISION_LABEL } from '@/features/preauth/labels';
import { useCaseQueries } from '@/features/queries/api/use-queries';
import { QueryThread } from '@/features/queries/components/QueryThread';
import { ClaimRequestPanel } from '@/features/claims/components/ClaimRequestPanel';
import { HOSPITAL_STATUS, formatDateTime } from '@/features/intake/status';
import { formatINR } from '@/lib/money';

function Panel({ id, title, aside, children }: { id?: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-xl border border-slate-200 bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {aside}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Money({ label, amount, note }: { label: string; amount: string | null; note?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-0.5 font-mono text-lg font-semibold text-slate-900">{formatINR(amount)}</div>
      {note && <div className="text-xs text-slate-500">{note}</div>}
    </div>
  );
}

export default function HospitalCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: request, isLoading, error } = useCaseDetail(id);
  const { data: timeline = [] } = useCaseTimeline(id);
  const { data: documents = [] } = useCaseDocuments(id);
  const { data: preAuths = [] } = usePreAuthDetail(id);
  const { data: queries = [] } = useCaseQueries(id);
  const queue = useUploadQueue();
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this case. <Link href="/hospital/cases" className="underline">Back to cases</Link>
      </div>
    );
  }
  if (isLoading || !request) return <div className="py-16 text-center text-slate-400">Loading…</div>;

  const status = HOSPITAL_STATUS[request.state];
  const preAuth = preAuths[0];
  const openQueries = queries.filter((q) => q.state === 'OPEN' || q.state === 'IN_PROGRESS');
  const pending = queue.files.filter((f) => f.status === 'queued' || f.status === 'failed').length;
  const shortfall =
    request.approvedAmount && request.estimatedAmount && request.approvedAmount !== request.estimatedAmount
      ? 'Less than requested'
      : undefined;

  async function handleUpload() {
    setUploadError(null);
    const { failed } = await queue.uploadAll(id);
    if (failed === 0) queue.setFiles([]);
    else setUploadError(`${failed} file${failed === 1 ? '' : 's'} did not upload. Press upload to try again.`);
  }

  return (
    <div className="space-y-5">
      <Link href="/hospital/cases" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> Cases
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900">
            <Link href={`/hospital/patients/${request.patient.id}`} className="hover:underline">{request.patient.fullName}</Link>
          </h2>
          <p className="text-sm text-slate-500">
            <span className="font-mono">{request.caseNumber}</span> · {request.payer.name} · opened {formatDateTime(request.openedAt)}
          </p>
        </div>
        <Badge variant={status.tone} className="shrink-0">{status.label}</Badge>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-3 py-5">
        <StageTracker state={request.state} claimRequested={!!request.claimRequestedAt} />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Money label="Requested" amount={request.estimatedAmount} />
        <Money label="Approved by insurer" amount={request.approvedAmount} note={shortfall} />
        <Money label="Final bill" amount={request.finalBillAmount} />
        <Money label="Settled" amount={request.settledAmount} />
      </div>

      {openQueries.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <strong>{openQueries.length} quer{openQueries.length === 1 ? 'y needs' : 'ies need'} your answer.</strong>{' '}
          The insurer’s clock is paused until it is answered. <a href="#queries" className="font-semibold underline">Go to queries</a>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel id="queries" title="Queries" aside={<span className="text-xs text-slate-500">{queries.length} total · {openQueries.length} to answer</span>}>
            <QueryThread queries={queries} viewer="hospital" />
          </Panel>

          <Panel title="Pre-authorisation" aside={preAuth && <span className="font-mono text-xs text-slate-500">{preAuth.referenceNo}</span>}>
            {!preAuth ? (
              <p className="text-sm text-slate-500">
                No pre-auth form was filed on the portal for this case
                {request.intakeKind === 'CLAIM' ? ' — it was raised directly as a claim.' : '.'}
              </p>
            ) : (
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-slate-500">Filed</dt><dd className="text-slate-900">{formatDateTime(preAuth.createdAt)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Sent to insurer</dt><dd className="text-slate-900">{preAuth.submittedAt ? formatDateTime(preAuth.submittedAt) : 'Not yet'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Insurer reference</dt><dd className="font-mono text-slate-900">{preAuth.payerReferenceNo ?? '—'}</dd></div>
                  <div><dt className="text-xs text-slate-500">Requested</dt><dd className="font-mono text-slate-900">{formatINR(preAuth.requestedAmount)}</dd></div>
                </dl>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Insurer’s decisions</h4>
                  {preAuth.responses.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      {preAuth.submittedAt ? 'Waiting for the insurer’s decision.' : 'The claims team is reviewing the request before sending it to the insurer.'}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {preAuth.responses.map((r) => (
                        <li key={r.id} className="rounded-lg border border-slate-200 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <Badge variant={r.decision === 'REJECTED' ? 'destructive' : r.decision === 'APPROVED' ? 'success' : 'warning'}>
                              {DECISION_LABEL[r.decision]}
                            </Badge>
                            <span className="text-xs text-slate-500">{formatDateTime(r.receivedAt)}</span>
                          </div>
                          {r.approvedAmount && (
                            <div className="mt-2 text-sm text-slate-700">
                              Approved <span className="font-mono font-semibold text-slate-900">{formatINR(r.approvedAmount)}</span> of {formatINR(preAuth.requestedAmount)} requested
                            </div>
                          )}
                          {r.remarks && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{r.remarks}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowForm((s) => !s)}
                    aria-expanded={showForm}
                    className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:underline"
                  >
                    <ChevronDown className={`h-4 w-4 transition-transform ${showForm ? 'rotate-180' : ''}`} />
                    {showForm ? 'Hide the request form' : 'View the request form as filed'}
                  </button>
                  {showForm && <div className="mt-4"><PreAuthFormView preAuth={preAuth} /></div>}
                </div>
              </div>
            )}
          </Panel>

          <Panel id="claim" title="Discharge and claim">
            <ClaimRequestPanel request={request} documents={documents} />
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Documents" aside={<span className="text-xs text-slate-500">{documents.length}</span>}>
            <div className="space-y-4">
              <DocumentList documents={documents} />
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add a document</h4>
                <FilePicker
                  kind={request.intakeKind ?? 'PREAUTH'}
                  types={['INSURANCE_CARD', 'ID_PROOF', 'CLINICAL_NOTE', 'INVESTIGATION_REPORT', 'IMAGING', 'ESTIMATE', 'INTERIM_BILL', 'OTHER']}
                  files={queue.files}
                  onChange={queue.setFiles}
                  disabled={queue.uploading}
                />
                {uploadError && <p className="text-sm text-red-700">{uploadError}</p>}
                {pending > 0 && (
                  <Button onClick={handleUpload} disabled={queue.uploading} className="w-full">
                    {queue.uploading ? 'Uploading…' : `Upload ${pending} file${pending === 1 ? '' : 's'}`}
                  </Button>
                )}
              </div>
            </div>
          </Panel>

          <Panel title="Timeline">
            <HospitalTimeline events={timeline} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
