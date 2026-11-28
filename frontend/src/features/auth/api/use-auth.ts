'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { portalForRole } from '@/lib/portals';

export interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  permissions: string[];
  facilityId: string;
  facilityIds: string[];
  primaryRole: string;
}

export function useCurrentUser() {
  return useQuery<CurrentUser>({
    queryKey: ['auth', 'me'],
    queryFn: async () => {
      const res = await fetch('/api/auth/me');
      if (!res.ok) throw new Error('not authenticated');
      return res.json();
    },
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { email: string; password: string }) => {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || data.code || 'Login failed');
      return data as { user: { id: string; email: string; displayName: string; primaryRole: string | null } };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['auth'] });
      const portal = portalForRole(data.user.primaryRole);
      router.push(portal?.path ?? '/');
    },
  });
}

export function useLogout() {
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await fetch('/api/auth/logout', { method: 'POST' });
    },
    onSuccess: () => {
      queryClient.clear();
      router.push('/login');
    },
  });
}
