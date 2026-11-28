'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { invalidateCase } from '@/features/preauth/api/use-preauth';
import type {
  CaseSummary,
  ClaimRequestInput,
  ClaimView,
  DischargeView,
  PaymentView,
  OpenClaimCaseInput,
  RecordFinalAuthorisationInput,
  MarkClaimSubmittedInput,
  RecordClaimDecisionInput,
  RecordPaymentInput,
} from '@insurance-os/contracts';

const post = <T,>(url: string, body: unknown) =>
  apiClient<T>(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Idempotency-Key': crypto.randomUUID() } });

export function useDischarge(caseId: string) {
  return useQuery<DischargeView>({
    queryKey: ['cases', caseId, 'discharge'],
    queryFn: () => apiClient<DischargeView>(`/v1/cases/${caseId}/discharge`),
    enabled: !!caseId,
  });
}

export function useClaim(caseId: string) {
  return useQuery<ClaimView | null>({
    queryKey: ['cases', caseId, 'claim'],
    queryFn: async () => (await apiClient<{ claim: ClaimView | null }>(`/v1/cases/${caseId}/claim`)).claim,
    enabled: !!caseId,
  });
}

export function usePayments(caseId: string) {
  return useQuery<PaymentView[]>({
    queryKey: ['cases', caseId, 'payments'],
    queryFn: () => apiClient<PaymentView[]>(`/v1/cases/${caseId}/payments`),
    enabled: !!caseId,
  });
}

export const openClaimCase = (patientId: string, input: OpenClaimCaseInput) =>
  post<CaseSummary>(`/v1/patients/${patientId}/claim-cases`, input);

export const sendDischargePapers = (caseId: string, input: ClaimRequestInput) =>
  post<CaseSummary>(`/v1/cases/${caseId}/discharge/papers`, input);

function useCaseMutation<TInput, TResult>(caseId: string, url: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => post<TResult>(url, input),
    onSuccess: () => invalidateCase(queryClient, caseId),
  });
}

export const useRecordFinalAuthorisation = (caseId: string) =>
  useCaseMutation<RecordFinalAuthorisationInput, DischargeView>(caseId, `/v1/cases/${caseId}/discharge/final-authorisation`);
export const useMarkClaimSubmitted = (caseId: string) =>
  useCaseMutation<MarkClaimSubmittedInput, ClaimView>(caseId, `/v1/cases/${caseId}/claim/mark-submitted`);
export const useRecordClaimDecision = (caseId: string) =>
  useCaseMutation<RecordClaimDecisionInput, ClaimView>(caseId, `/v1/cases/${caseId}/claim/decision`);
export const useRecordPayment = (caseId: string) =>
  useCaseMutation<RecordPaymentInput, PaymentView>(caseId, `/v1/cases/${caseId}/payments`);
