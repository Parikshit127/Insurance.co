import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, SESSION_COOKIE } from '@/lib/auth';

export async function POST(req: NextRequest) {
  const body = await req.json();

  const backendRes = await fetch(`${BACKEND_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await backendRes.json();

  if (!backendRes.ok) {
    return NextResponse.json(data, { status: backendRes.status });
  }

  // The login response only carries token + basic identity — permissions and
  // role are resolved fresh per-request from the DB (see AuthGuard), never
  // trusted from the token. Fetch /me once here so the client can redirect to
  // the right portal without a second round trip.
  const meRes = await fetch(`${BACKEND_URL}/v1/auth/me`, {
    headers: { Authorization: `Bearer ${data.token}` },
  });
  const me = meRes.ok ? await meRes.json() : null;

  const res = NextResponse.json({ user: { ...data.user, primaryRole: me?.primaryRole ?? null } });
  res.cookies.set(SESSION_COOKIE, data.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 12,
  });
  return res;
}
