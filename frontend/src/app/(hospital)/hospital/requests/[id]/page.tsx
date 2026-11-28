'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { useCaseDetail, useCaseTimeline } from '@/features/cases/api/use-cases';
import { useCaseDocuments } from '@/features/documents/api/use-documents';
import { DocumentList } from '@/features/documents/components/DocumentList';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { HOSPITAL_STATUS, eventLabel } from '@/features/intake/status';

export default function HospitalRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: request, isLoading, error } = useCaseDetail(id);
  const { data: timeline = [] } = useCaseTimeline(id);
  const { data: documents = [] } = useCaseDocuments(id);
  const queue = useUploadQueue();
  const [uploadError, setUploadError] = useState<string | null>(null);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Could not load this request. <Link href="/hospital" className="underline">Back to your requests</Link>
      </div>
    );
  }
  if (isLoading || !request) {
    return <div className="py-16 text-center text-slate-400">Loading…</div>;
  }

  const status = HOSPITAL_STATUS[request.state];
  const pending = queue.files.filter((f) => f.status === 'queued' || f.status === 'failed').length;

  async function handleUpload() {
    setUploadError(null);
    const failed = await queue.uploadAll(id);
    if (failed === 0) queue.setFiles([]);
    else setUploadError(`${failed} file${failed === 1 ? '' : 's'} did not upload. Press upload to try again.`);
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <Link href="/hospital" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="w-4 h-4" /> Your requests
      </Link>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900 truncate">{request.patient.fullName}</h2>
          <p className="text-sm text-slate-500">
            <span className="font-mono">{request.caseNumber}</span> · {request.payer.name}
          </p>
        </div>
        <Badge variant={status.tone} className="shrink-0">{status.label}</Badge>
      </div>

      {request.state === 'INTAKE_RECEIVED' && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          We have your request. Our claims team is reading the documents now — you will see the status change here.
        </div>
      )}

      <Card>
        <CardHeader><CardTitle className="text-sm">Documents</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <DocumentList documents={documents} />
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Add more</h4>
            <FilePicker kind={request.intakeKind ?? 'PREAUTH'} files={queue.files} onChange={queue.setFiles} disabled={queue.uploading} />
            {uploadError && <p className="text-sm text-red-700">{uploadError}</p>}
            {pending > 0 && (
              <Button onClick={handleUpload} disabled={queue.uploading} className="w-full bg-blue-600 hover:bg-blue-700">
                {queue.uploading ? 'Uploading…' : `Upload ${pending} file${pending === 1 ? '' : 's'}`}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-sm">What has happened</CardTitle></CardHeader>
        <CardContent>
          {timeline.length === 0 ? (
            <p className="text-sm text-slate-400">Nothing yet.</p>
          ) : (
            <ol className="space-y-3">
              {[...timeline].reverse().map((event) => (
                <li key={event.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                  <div className="font-medium text-slate-800">{eventLabel(event.type)}</div>
                  <div className="text-xs text-slate-400">
                    {new Date(event.occurredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
