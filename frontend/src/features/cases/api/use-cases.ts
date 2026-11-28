'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { CaseSummary, CreateCaseInput, TransitionCaseInput, WorkQueueResponse, PortfolioSummary } from '@insurance-os/contracts';

export function useWorkQueue() {
  return useQuery<WorkQueueResponse>({
    queryKey: ['cases', 'work-queue'],
    queryFn: () => apiClient<WorkQueueResponse>('/v1/cases/work-queue'),
  });
}

export function usePortfolioSummary() {
  return useQuery<PortfolioSummary>({
    queryKey: ['cases', 'summary'],
    queryFn: () => apiClient<PortfolioSummary>('/v1/cases/summary'),
  });
}

/** Up to 200 cases matching a search over case number, patient name and UHID. */
export function useCaseSearch(search: string) {
  const term = search.trim();
  return useQuery<CaseSummary[]>({
    queryKey: ['cases', 'search', term],
    queryFn: () => apiClient<CaseSummary[]>(`/v1/cases?limit=200${term ? `&search=${encodeURIComponent(term)}` : ''}`),
  });
}

export function useCases() {
  return useQuery<CaseSummary[]>({
    queryKey: ['cases'],
    queryFn: () => apiClient<CaseSummary[]>('/v1/cases'),
  });
}

export function useCaseDetail(id: string) {
  return useQuery<CaseSummary>({
    queryKey: ['cases', id],
    queryFn: () => apiClient<CaseSummary>(`/v1/cases/${id}`),
    enabled: !!id,
  });
}

export function useCaseTimeline(caseId: string) {
  return useQuery<Array<{ id: string; sequence: number; type: string; occurredAt: string; fromState: string | null; toState: string | null; reason: string | null }>>({
    queryKey: ['cases', caseId, 'timeline'],
    queryFn: () => apiClient(`/v1/cases/${caseId}/timeline`),
    enabled: !!caseId,
  });
}

export function useCreateCase() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateCaseInput) =>
      apiClient<CaseSummary>('/v1/cases', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
    },
  });
}

export function useTransitionCase(caseId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: TransitionCaseInput) =>
      apiClient<CaseSummary>(`/v1/cases/${caseId}/transition`, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['cases', caseId] });
    },
  });
}
