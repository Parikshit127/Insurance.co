'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { PatientListItem, PatientProfile, RegisterPatientInput } from '@insurance-os/contracts';

export function usePatients(search: string) {
  const term = search.trim();
  return useQuery<PatientListItem[]>({
    queryKey: ['patients', term],
    queryFn: () => apiClient<PatientListItem[]>(`/v1/patients${term ? `?search=${encodeURIComponent(term)}` : ''}`),
  });
}

export function usePatient(id: string) {
  return useQuery<PatientProfile>({
    queryKey: ['patients', 'profile', id],
    queryFn: () => apiClient<PatientProfile>(`/v1/patients/${id}`),
    enabled: !!id,
  });
}

export function useRegisterPatient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterPatientInput) =>
      apiClient<PatientProfile>('/v1/patients', {
        method: 'POST',
        body: JSON.stringify(input),
        headers: { 'Idempotency-Key': crypto.randomUUID() },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['patients'] }),
  });
}
