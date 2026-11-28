'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { CaseSummary, CreateIntakeInput, PayerOption } from '@insurance-os/contracts';

export function usePayers() {
  return useQuery<PayerOption[]>({
    queryKey: ['payers'],
    queryFn: () => apiClient<PayerOption[]>('/v1/payers'),
    staleTime: 5 * 60_000,
  });
}

export function useCreateIntake() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateIntakeInput) =>
      apiClient<CaseSummary>('/v1/intake', {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
  });
}
