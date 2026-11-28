'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { CreateUserInput, GrantRoleScopeInput, RoleSummary, UserRoleScopeSummary } from '@insurance-os/contracts';

export function useUsers() {
  return useQuery<UserRoleScopeSummary[]>({
    queryKey: ['identity', 'users'],
    queryFn: () => apiClient<UserRoleScopeSummary[]>('/v1/users'),
  });
}

export function useRoles() {
  return useQuery<RoleSummary[]>({
    queryKey: ['identity', 'roles'],
    queryFn: () => apiClient<RoleSummary[]>('/v1/users/roles'),
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) =>
      apiClient('/v1/users', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['identity', 'users'] }),
  });
}

export function useGrantRoleScope() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: GrantRoleScopeInput }) =>
      apiClient(`/v1/users/${userId}/role-scopes`, { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['identity', 'users'] }),
  });
}

export function useRevokeRoleScope() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (scopeId: string) =>
      apiClient(`/v1/users/role-scopes/${scopeId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['identity', 'users'] }),
  });
}
