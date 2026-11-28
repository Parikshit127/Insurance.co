import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, getSessionToken } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const token = await getSessionToken();
  if (!token) return NextResponse.json({ code: 'AUTH_TOKEN_MISSING' }, { status: 401 });

  const facilityId = req.nextUrl.searchParams.get('facilityId');
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (facilityId) headers['X-Facility-Id'] = facilityId;

  const backendRes = await fetch(`${BACKEND_URL}/v1/auth/me`, { headers });
  const data = await backendRes.json();
  return NextResponse.json(data, { status: backendRes.status });
}
