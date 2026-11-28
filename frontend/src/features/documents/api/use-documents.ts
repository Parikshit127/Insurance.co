'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type {
  DocumentSummary,
  DocumentType,
  DocumentUrlResponse,
  PresignResponse,
  RequestPresignInput,
} from '@insurance-os/contracts';

export function useCaseDocuments(caseId: string) {
  return useQuery<DocumentSummary[]>({
    queryKey: ['documents', caseId],
    queryFn: () => apiClient<DocumentSummary[]>(`/v1/cases/${caseId}/documents`),
    enabled: !!caseId,
  });
}

/**
 * Reserve → upload straight to storage → confirm. The file bytes never pass
 * through our API; only the confirm step does, and that is where the server
 * re-reads, hashes and scans what actually landed.
 */
export async function uploadDocument(caseId: string, file: File, type: DocumentType): Promise<DocumentSummary> {
  const presign = await apiClient<PresignResponse>('/v1/documents/presign', {
    method: 'POST',
    body: JSON.stringify({
      caseId,
      type,
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    } as RequestPresignInput),
  });

  const put = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  if (!put.ok) throw new Error('Upload to storage failed');

  return apiClient<DocumentSummary>(`/v1/documents/${presign.documentId}/complete`, { method: 'POST', body: '{}' });
}

/** A fresh 60-second link each time; every call is recorded as a view. */
export async function openDocument(documentId: string): Promise<void> {
  const { url } = await apiClient<DocumentUrlResponse>(`/v1/documents/${documentId}/url`);
  window.open(url, '_blank', 'noopener,noreferrer');
}
