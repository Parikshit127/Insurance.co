'use client';

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { uploadDocument } from './api/use-documents';
import type { PickedFile } from './components/FilePicker';

/**
 * Uploads every queued or previously failed file against a case, in parallel,
 * tracking each one separately — one bad file must not hide the others having
 * arrived. Resolves to how many failed and the ids of the documents that landed.
 */
export function useUploadQueue() {
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const queryClient = useQueryClient();

  const uploadAll = useCallback(
    async (caseId: string): Promise<{ failed: number; documentIds: string[] }> => {
      const pending = files.filter((f) => f.status === 'queued' || f.status === 'failed');
      if (pending.length === 0) return { failed: 0, documentIds: [] };

      setUploading(true);
      const patch = (key: string, change: Partial<PickedFile>) =>
        setFiles((prev) => prev.map((f) => (f.key === key ? { ...f, ...change } : f)));

      const results = await Promise.all(
        pending.map(async (f) => {
          patch(f.key, { status: 'uploading', error: undefined });
          try {
            const doc = await uploadDocument(caseId, f.file, f.type);
            patch(f.key, { status: 'done' });
            return doc.id;
          } catch (e) {
            patch(f.key, { status: 'failed', error: e instanceof Error ? e.message : 'Upload failed' });
            return null;
          }
        }),
      );

      setUploading(false);
      queryClient.invalidateQueries({ queryKey: ['documents', caseId] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'timeline'] });
      const documentIds = results.filter((id): id is string => id !== null);
      return { failed: results.length - documentIds.length, documentIds };
    },
    [files, queryClient],
  );

  return { files, setFiles, uploading, uploadAll };
}
