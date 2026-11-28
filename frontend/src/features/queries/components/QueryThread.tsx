'use client';

import React, { useState } from 'react';
import { Clock, CheckCircle2, MessageCircleQuestion } from 'lucide-react';
import type { QueryDetail } from '@insurance-os/contracts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { FilePicker } from '@/features/documents/components/FilePicker';
import { useUploadQueue } from '@/features/documents/use-upload-queue';
import { useRespondToQuery, useCloseQuery } from '../api/use-queries';
import { QUERY_CATEGORY_LABEL } from '@/features/preauth/labels';
import { formatDateTime } from '@/features/intake/status';

const ANSWER_DOC_TYPES = ['INVESTIGATION_REPORT', 'CLINICAL_NOTE', 'IMAGING', 'PRESCRIPTION', 'ID_PROOF', 'INSURANCE_CARD', 'ESTIMATE', 'OTHER'] as const;

function stateBadge(q: QueryDetail, viewer: 'hospital' | 'ops') {
  if (q.state === 'CLOSED') return <Badge variant="success">Closed</Badge>;
  if (q.state === 'RESPONDED') return <Badge variant="secondary">{viewer === 'hospital' ? 'Answered — with claims team' : 'Hospital has answered'}</Badge>;
  return <Badge variant="warning">{viewer === 'hospital' ? 'Needs your answer' : 'Waiting on hospital'}</Badge>;
}

function ReplyBox({ query }: { query: QueryDetail }) {
  const respond = useRespondToQuery(query.caseId);
  const queue = useUploadQueue();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Documents that have already landed are kept across a retry, so a second attempt does not lose them.
  const [uploaded, setUploaded] = useState<string[]>([]);
  const busy = respond.isPending || queue.uploading;

  async function send() {
    setError(null);
    const { failed, documentIds } = await queue.uploadAll(query.caseId);
    const all = [...uploaded, ...documentIds];
    setUploaded(all);
    if (failed > 0) {
      setError(`${failed} file${failed === 1 ? '' : 's'} did not upload. Press send to try again.`);
      return;
    }
    respond.mutate(
      { queryId: query.id, input: { bodyText: text.trim(), documentIds: all } },
      { onSuccess: () => { setText(''); setUploaded([]); queue.setFiles([]); }, onError: (e) => setError(e instanceof Error ? e.message : 'Could not send the answer') },
    );
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <label htmlFor={`reply-${query.id}`} className="block text-sm font-medium text-slate-700">Your answer</label>
      <textarea
        id={`reply-${query.id}`}
        rows={3}
        value={text}
        disabled={busy}
        onChange={(e) => setText(e.target.value)}
        placeholder="Write the answer, and attach the document if one was asked for."
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      <FilePicker kind="PREAUTH" types={[...ANSWER_DOC_TYPES]} files={queue.files} onChange={queue.setFiles} disabled={busy} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <Button onClick={send} disabled={busy || text.trim().length === 0}>
        {queue.uploading ? 'Uploading…' : respond.isPending ? 'Sending…' : 'Send answer'}
      </Button>
    </div>
  );
}

export function QueryThread({ queries, viewer }: { queries: QueryDetail[]; viewer: 'hospital' | 'ops' }) {
  const close = useCloseQuery(queries[0]?.caseId ?? '');

  if (queries.length === 0) {
    return <p className="text-sm text-slate-400">No queries on this case.</p>;
  }

  return (
    <ul className="space-y-4">
      {queries.map((q) => {
        const open = q.state !== 'CLOSED' && q.state !== 'EXPIRED';
        const overdue = open && q.state !== 'RESPONDED' && q.dueAt !== null && new Date(q.dueAt).getTime() < Date.now();
        return (
          <li key={q.id} className="rounded-lg border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <MessageCircleQuestion className="h-4 w-4 text-slate-400" />
              <span className="font-mono text-xs text-slate-500">{q.queryNumber}</span>
              <span className="text-xs text-slate-500">{QUERY_CATEGORY_LABEL[q.category]} · {q.fromPayer ? 'From the insurer' : 'From the claims team'}</span>
              <span className="ml-auto">{stateBadge(q, viewer)}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-slate-900">{q.askText}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>Raised {formatDateTime(q.receivedAt)}</span>
              {open && q.dueAt && (
                <span className={`inline-flex items-center gap-1 ${overdue ? 'font-semibold text-red-700' : ''}`}>
                  <Clock className="h-3 w-3" /> {overdue ? 'Overdue — was due' : 'Answer by'} {formatDateTime(q.dueAt)}
                </span>
              )}
              {q.closedAt && <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> Closed {formatDateTime(q.closedAt)}</span>}
            </div>

            {q.responses.length > 0 && (
              <ul className="mt-3 space-y-2 border-l-2 border-blue-200 pl-3">
                {q.responses.map((r) => (
                  <li key={r.id} className="text-sm">
                    <p className="whitespace-pre-wrap text-slate-800">{r.bodyText}</p>
                    <p className="text-xs text-slate-500">
                      Hospital answered {formatDateTime(r.createdAt)}
                      {r.documentIds.length > 0 && ` · ${r.documentIds.length} document${r.documentIds.length === 1 ? '' : 's'} attached`}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {viewer === 'hospital' && open && <ReplyBox query={q} />}
            {viewer === 'ops' && open && (
              <Button variant="outline" size="sm" className="mt-3" disabled={close.isPending} onClick={() => close.mutate(q.id)}>
                Close query
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
