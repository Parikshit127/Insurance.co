// Every call goes through the Next.js BFF proxy (app/api/backend/[...path]),
// which attaches the bearer token from the httpOnly session cookie
// server-side. The browser never sees the token — see CLAUDE.md's
// "browser never holds a bearer token" frontend convention.
export async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const path = endpoint.startsWith('/') ? endpoint.slice(1) : endpoint;
  const url = `/api/backend/${path}`;

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorDetail = 'API request failed';
    try {
      const errJson = await response.json();
      errorDetail = errJson.detail || errJson.message || errorDetail;
    } catch {
      // ignore
    }
    throw new Error(errorDetail);
  }

  return response.json();
}
