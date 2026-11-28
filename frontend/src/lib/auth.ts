import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'ios_session';

export async function getSessionToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}

export const BACKEND_URL = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export interface ServerCurrentUser {
  id: string;
  email: string;
  displayName: string;
  permissions: string[];
  facilityId: string;
  facilityIds: string[];
  primaryRole: string;
}

/** Server-only: for a portal layout's access gate (redirect to /login or to
 * the user's actual portal). Calls the backend directly — no need to hop
 * through the /api/auth/me route when already running server-side. */
export async function getCurrentUserServer(): Promise<ServerCurrentUser | null> {
  const token = await getSessionToken();
  if (!token) return null;

  const res = await fetch(`${BACKEND_URL}/v1/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  return res.json();
}
