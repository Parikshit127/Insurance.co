'use client';

import React, { useState } from 'react';
import { FileText, ExternalLink, AlertTriangle, Loader2 } from 'lucide-react';
import type { DocumentSummary } from '@insurance-os/contracts';
import { DOCUMENT_TYPE_LABEL } from '../document-types';
import { openDocument } from '../api/use-documents';

function formatSize(bytes: number | null): string {
  if (bytes == null) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentList({ documents }: { documents: DocumentSummary[] }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (documents.length === 0) {
    return <p className="text-sm text-slate-400">No documents yet.</p>;
  }

  async function handleOpen(id: string) {
    setOpening(id);
    setError(null);
    try {
      await openDocument(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the document');
    } finally {
      setOpening(null);
    }
  }

  return (
    <div className="space-y-2">
      {documents.map((d) => {
        const available = d.scanState === 'CLEAN';
        return (
          <div key={d.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-800">{DOCUMENT_TYPE_LABEL[d.type]}</div>
              <div className="text-xs text-slate-500 truncate">
                {d.title}
                {d.sizeBytes != null && ` · ${formatSize(d.sizeBytes)}`}
              </div>
            </div>
            {available ? (
              <button
                type="button"
                onClick={() => handleOpen(d.id)}
                disabled={opening === d.id}
                className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline disabled:opacity-50"
              >
                {opening === d.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />}
                View
              </button>
            ) : d.scanState === 'PENDING' ? (
              <span className="shrink-0 text-xs text-slate-400">Upload not finished</span>
            ) : (
              <span className="shrink-0 inline-flex items-center gap-1 text-xs text-red-700">
                <AlertTriangle className="w-3.5 h-3.5" /> Rejected
              </span>
            )}
          </div>
        );
      })}
      {error && <p className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
