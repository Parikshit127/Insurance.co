'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { EligibilitySummary, RecordEligibilityCheckInput } from '@insurance-os/contracts';

export function useEligibilityChecks(caseId: string) {
  return useQuery<EligibilitySummary[]>({
    queryKey: ['eligibility', caseId],
    queryFn: () => apiClient<EligibilitySummary[]>(`/v1/cases/${caseId}/eligibility-checks`),
    enabled: !!caseId,
  });
}

export function useRecordEligibilityCheck(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordEligibilityCheckInput) =>
      apiClient<EligibilitySummary>(`/v1/cases/${caseId}/eligibility-checks`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['eligibility', caseId] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId, 'timeline'] });
      queryClient.invalidateQueries({ queryKey: ['cases', 'work-queue'] });
    },
  });
}
