'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { PreAuthSummary, SubmitPreAuthInput } from '@insurance-os/contracts';

export function usePreAuths(caseId: string) {
  return useQuery<PreAuthSummary[]>({
    queryKey: ['preauth', caseId],
    queryFn: () => apiClient<PreAuthSummary[]>(`/v1/cases/${caseId}/preauth`),
    enabled: !!caseId,
  });
}

export function useSubmitPreAuth(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitPreAuthInput) =>
      apiClient<PreAuthSummary>(`/v1/cases/${caseId}/preauth`, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['preauth', caseId] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'timeline'] });
      queryClient.invalidateQueries({ queryKey: ['cases', 'work-queue'] });
    },
  });
}
