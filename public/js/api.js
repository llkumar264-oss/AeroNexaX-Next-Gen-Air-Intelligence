/** Thin client for the backend API with timeouts and readable errors. */

/** Error returned by the JSON API, carrying HTTP status and optional field details. */
export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/**
 * Format an API error together with any field-level validation details.
 * @param {Error & { details?: { message: string }[] }} error
 * @returns {string}
 */
export function formatApiError(error) {
  const details = error.details?.map((detail) => detail.message).join(' ');
  return details ? `${error.message} ${details}` : error.message;
}

async function request(path, { method = 'GET', body, timeoutMs = 30_000, signal, headers = {} } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json', ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (error.name === 'AbortError' && signal?.aborted) throw error;
    throw new ApiError('Network problem. Check your connection and try again.', 0);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload.error?.message ?? 'Something went wrong.', response.status, payload.error?.details);
  }
  return payload;
}

/** Typed API client wrapping all backend endpoints. */
export const api = {
  meta: () => request('/api/meta', { timeoutMs: 5000 }),
  geocode: (query, signal) => request(`/api/geocode?q=${encodeURIComponent(query)}`, { signal, timeoutMs: 8000 }),
  air: ({ lat, lon }) => request(`/api/air?lat=${lat}&lon=${lon}`),
  plan: (body) => request('/api/plan', { method: 'POST', body }),
  ask: (body) => request('/api/ask', { method: 'POST', body }),
  complaints: ({ lat, lon, radiusKm, status, category }) => {
    const query = new URLSearchParams({ lat, lon, radiusKm });
    if (status) query.set('status', status);
    if (category) query.set('category', category);
    return request(`/api/complaints?${query}`);
  },
  report: (body) => request('/api/complaints', { method: 'POST', body }),
  confirmReport: (id) => request(`/api/complaints/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  moderate: (id, body, token) =>
    request(`/api/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
      headers: { authorization: `Bearer ${token}` },
    }),
};
