import { ApiError } from '@danbro96/lupira-http/apiError';
import { authPort } from '@danbro96/lupira-http/authPort';

/**
 * Custom fetch invoked by every Orval-generated request. Returns the parsed body, matching
 * `includeHttpResponseReturnType: false` in orval.config.ts.
 *
 * Owns the base URL (read live through the auth port, so the settings-screen override is always honoured),
 * bearer injection, content-type handling, 204 → undefined, and non-2xx → `ApiError`.
 */
export async function apiFetch<T>(
  url: string,
  init?: RequestInit,
): Promise<T> {
  const port = authPort();
  const apiUrl = port.getApiUrl();
  const token = port.getToken();
  if (!apiUrl) {
    throw new ApiError(0, 'API base URL is not configured.');
  }

  const headers = new Headers(init?.headers ?? {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  // FormData sets its own multipart/form-data boundary — leave it alone.
  const isFormData =
    typeof FormData !== 'undefined' && init?.body instanceof FormData;
  if (init?.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const fullUrl = apiUrl.replace(/\/$/, '') + url;
  let res = await fetch(fullUrl, { ...init, headers });

  // Reactive re-auth: a 401 means the token was rejected (expired early / clock skew so the
  // proactive refresh never fired) and the request was NOT executed — safe to refresh once and
  // retry for any method. refreshIfNeeded owns the clear/keep decision: a definitive failure
  // clears the session (→ login) and returns null; a transient one keeps it and returns the same
  // token, so the 401 just surfaces and recovers on the next request. We pass the token actually
  // sent so a concurrent refresh isn't mistaken for a fresh one.
  if (res.status === 401 && token) {
    const fresh = await port.refresh(true, token);
    if (fresh && fresh !== token) {
      headers.set('Authorization', `Bearer ${fresh}`);
      res = await fetch(fullUrl, { ...init, headers });
    }
  }

  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new ApiError(res.status, text || res.statusText);
  }

  if (res.status === 204) return undefined as T;

  const contentType = res.headers.get('content-type') ?? '';
  return (contentType.includes('application/json') ? await res.json() : await res.text()) as T;
}

export default apiFetch;
