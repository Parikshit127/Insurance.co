'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { invalidateCase } from '@/features/preauth/api/use-preauth';
import type { CaseSummary, ClaimRequestInput } from '@insurance-os/contracts';

export function useRequestClaim(caseId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ClaimRequestInput) =>
      apiClient<CaseSummary>(`/v1/cases/${caseId}/claim-request`, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}
