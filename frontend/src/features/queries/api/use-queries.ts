'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { invalidateCase } from '@/features/preauth/api/use-preauth';
import type { QueryDetail, RaiseQueryInput, RespondToQueryInput } from '@insurance-os/contracts';

export function useCaseQueries(caseId: string) {
  return useQuery<QueryDetail[]>({
    queryKey: ['queries', caseId],
    queryFn: () => apiClient<QueryDetail[]>(`/v1/cases/${caseId}/queries`),
    enabled: !!caseId,
  });
}

export function useRaiseQuery(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RaiseQueryInput) =>
      apiClient<QueryDetail>(`/v1/cases/${caseId}/queries`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}

export function useRespondToQuery(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { queryId: string; input: RespondToQueryInput }) =>
      apiClient<QueryDetail>(`/v1/queries/${v.queryId}/responses`, { method: 'POST', body: JSON.stringify(v.input) }),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}

export function useCloseQuery(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (queryId: string) => apiClient<QueryDetail>(`/v1/queries/${queryId}/close`, { method: 'POST', body: '{}' }),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}
