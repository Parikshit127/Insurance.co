'use client';

import React, { useRef, useState } from 'react';
import { UploadCloud, X, Check, Loader2, AlertTriangle, Camera } from 'lucide-react';
import { MAX_DOCUMENT_BYTES, UPLOAD_MIME_TYPES } from '@insurance-os/contracts';
import type { DocumentType, IntakeKind } from '@insurance-os/contracts';
import { DOCUMENT_TYPE_LABEL, DOCUMENT_TYPES_FOR_KIND } from '../document-types';

export interface PickedFile {
  key: string;
  file: File;
  type: DocumentType;
  status: 'queued' | 'uploading' | 'done' | 'failed';
  error?: string;
}

const ACCEPT = UPLOAD_MIME_TYPES.join(',');

function problemWith(file: File): string | null {
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(file.type)) return 'Only PDF, JPG, PNG or WebP files';
  if (file.size > MAX_DOCUMENT_BYTES) return 'Larger than 50 MB';
  if (file.size === 0) return 'File is empty';
  return null;
}

/**
 * Chooses files and what each one is. Uploading is the parent's job — this
 * only holds the list, so the same picker serves a brand-new request (where
 * the case does not exist yet) and adding to an existing one.
 */
export function FilePicker({
  kind,
  files,
  onChange,
  disabled,
  types,
}: {
  kind: IntakeKind;
  /** Overrides the document types offered for `kind`, most likely first. */
  types?: DocumentType[];
  files: PickedFile[];
  onChange: (files: PickedFile[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);
  const options = types ?? DOCUMENT_TYPES_FOR_KIND[kind];

  function add(list: FileList | null) {
    if (!list) return;
    const problems: string[] = [];
    const taken = new Set(files.map((f) => f.type));
    const added: PickedFile[] = [];

    for (const file of Array.from(list)) {
      const problem = problemWith(file);
      if (problem) {
        problems.push(`${file.name}: ${problem}`);
        continue;
      }
      // Default each new file to the first type not already present — the
      // form first, then the card, and so on. The coordinator can change it.
      const type = options.find((t) => t !== 'OTHER' && !taken.has(t)) ?? 'OTHER';
      taken.add(type);
      added.push({ key: crypto.randomUUID(), file, type, status: 'queued' });
    }

    setRejected(problems);
    if (added.length > 0) onChange([...files, ...added]);
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (!disabled) add(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors ${
          dragging ? 'border-blue-500 bg-blue-50' : 'border-slate-300 bg-white'
        }`}
      >
        <UploadCloud className="w-7 h-7 mx-auto text-slate-400" />
        <p className="mt-2 text-sm text-slate-600">Drop files here, or</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Choose files
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Camera className="w-4 h-4" /> Take photo
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-400">PDF, JPG, PNG or WebP · up to 50 MB each</p>
        <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden"
          onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
          onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>

      {rejected.length > 0 && (
        <ul className="text-xs text-red-700 space-y-0.5">
          {rejected.map((r) => <li key={r}>Not added — {r}</li>)}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f) => (
            <li key={f.key} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm text-slate-800 truncate">{f.file.name}</div>
                {f.status === 'failed' && <div className="text-xs text-red-700">{f.error ?? 'Upload failed'}</div>}
              </div>
              <select
                value={f.type}
                disabled={disabled || f.status !== 'queued'}
                onChange={(e) => onChange(files.map((x) => (x.key === f.key ? { ...x, type: e.target.value as DocumentType } : x)))}
                className="shrink-0 max-w-[45%] rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 disabled:bg-slate-50"
                aria-label={`What is ${f.file.name}?`}
              >
                {options.map((t) => <option key={t} value={t}>{DOCUMENT_TYPE_LABEL[t]}</option>)}
              </select>
              <span className="shrink-0 w-5 flex justify-center">
                {f.status === 'queued' && (
                  <button type="button" disabled={disabled} onClick={() => onChange(files.filter((x) => x.key !== f.key))}
                    className="text-slate-400 hover:text-red-600" aria-label={`Remove ${f.file.name}`}>
                    <X className="w-4 h-4" />
                  </button>
                )}
                {f.status === 'uploading' && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
                {f.status === 'done' && <Check className="w-4 h-4 text-emerald-600" />}
                {f.status === 'failed' && <AlertTriangle className="w-4 h-4 text-red-600" />}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
