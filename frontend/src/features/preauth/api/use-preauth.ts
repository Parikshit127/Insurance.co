'use client';

import { useQuery, useMutation, useQueryClient, QueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type {
  CaseSummary,
  PreAuthSummary,
  PreAuthDetail,
  SubmitPreAuthInput,
  MarkPreAuthSubmittedInput,
  RecordPreAuthResponseInput,
} from '@insurance-os/contracts';

/** Everything on screen that a change to a case can make stale. */
export function invalidateCase(queryClient: QueryClient, caseId: string) {
  queryClient.invalidateQueries({ queryKey: ['preauth', caseId] });
  queryClient.invalidateQueries({ queryKey: ['queries', caseId] });
  queryClient.invalidateQueries({ queryKey: ['documents', caseId] });
  queryClient.invalidateQueries({ queryKey: ['cases'] });
  queryClient.invalidateQueries({ queryKey: ['patients'] });
}

const post = <T,>(url: string, body: unknown) =>
  apiClient<T>(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } });

export function usePreAuths(caseId: string) {
  return useQuery<PreAuthSummary[]>({
    queryKey: ['preauth', caseId],
    queryFn: () => apiClient<PreAuthSummary[]>(`/v1/cases/${caseId}/preauth`),
    enabled: !!caseId,
  });
}

export function usePreAuthDetail(caseId: string) {
  return useQuery<PreAuthDetail[]>({
    queryKey: ['preauth', caseId, 'detail'],
    queryFn: () => apiClient<PreAuthDetail[]>(`/v1/cases/${caseId}/preauth/detail`),
    enabled: !!caseId,
  });
}

export function useSubmitPreAuth(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitPreAuthInput) => post<PreAuthSummary>(`/v1/cases/${caseId}/preauth`, input),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}

/** The hospital desk's filled request form. `input` is validated against PreAuthFormInput by the caller. */
export function useRequestPreAuth(patientId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: unknown) => post<CaseSummary>(`/v1/patients/${patientId}/preauth-requests`, input),
    onSuccess: (created) => invalidateCase(queryClient, created.id),
  });
}

export function useMarkPreAuthSubmitted(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { preAuthId: string; input: MarkPreAuthSubmittedInput }) =>
      post<PreAuthDetail>(`/v1/cases/${caseId}/preauth/${v.preAuthId}/mark-submitted`, v.input),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}

export function useRecordPreAuthResponse(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { preAuthId: string; input: RecordPreAuthResponseInput }) =>
      post<PreAuthDetail>(`/v1/cases/${caseId}/preauth/${v.preAuthId}/response`, v.input),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}
