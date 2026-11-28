import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_URL, getSessionToken } from '@/lib/auth';

// The BFF proxy: the browser never holds a bearer token. It calls this route,
// which attaches the token from the httpOnly session cookie server-side and
// forwards to the real backend. Passes through the handful of headers the
// backend pipeline actually reads (facility selection, idempotency).
const FORWARDED_REQUEST_HEADERS = ['x-facility-id', 'idempotency-key', 'x-idempotency-key'];

async function proxy(req: NextRequest, path: string[]): Promise<NextResponse> {
  const token = await getSessionToken();
  if (!token) {
    return NextResponse.json({ code: 'AUTH_TOKEN_MISSING', title: 'Not authenticated' }, { status: 401 });
  }

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = req.headers.get(name);
    if (value) headers[name] = value;
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method);
  if (hasBody) headers['Content-Type'] = 'application/json';

  const url = `${BACKEND_URL}/${path.join('/')}${req.nextUrl.search}`;
  const backendRes = await fetch(url, {
    method: req.method,
    headers,
    body: hasBody ? await req.text() : undefined,
  });

  const contentType = backendRes.headers.get('content-type') || '';
  if (!contentType.includes('application/json') && !contentType.includes('application/problem+json')) {
    return new NextResponse(await backendRes.text(), { status: backendRes.status });
  }

  const data = await backendRes.json();
  return NextResponse.json(data, { status: backendRes.status });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}
export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}
export async function PUT(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path);
}
