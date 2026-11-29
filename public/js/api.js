/** Thin client for the backend API with timeouts and readable errors. */

/** Error returned by the JSON API, carrying HTTP status and optional field details. */
export class ApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {Array<{ field?: string, message: string }>} [details]
   */
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

/**
 * Format an API error together with any field-level validation details.
 * @param {unknown} error
 * @returns {string}
 */
export function formatApiError(error) {
  if (!(error instanceof Error)) return 'Something went wrong.';
  const details = /** @type {Error & { details?: { message: string }[] }} */ (error).details
    ?.map((detail) => detail.message)
    .join(' ');
  return details ? `${error.message} ${details}` : error.message;
}

/**
 * @typedef {Object} RequestOptions
 * @property {string} [method]
 * @property {unknown} [body]
 * @property {number} [timeoutMs]
 * @property {AbortSignal} [signal]
 * @property {Record<string, string>} [headers]
 */

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * @param {number} timeoutMs
 * @param {AbortSignal} [externalSignal]
 */
function createTimeoutSignal(timeoutMs, externalSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs);
  const onAbort = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * @param {Response} response
 */
async function readJsonPayload(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(payload.error?.message ?? 'Something went wrong.', response.status, payload.error?.details);
  }
  return payload;
}

/**
 * @param {unknown} error
 * @param {AbortSignal | undefined} signal
 * @returns {never}
 */
function rethrowRequestError(error, signal) {
  if (error instanceof ApiError) throw error;
  if (error instanceof Error && error.name === 'AbortError' && signal?.aborted) throw error;
  throw new ApiError('Network problem. Check your connection and try again.', 0);
}

/**
 * Perform a JSON HTTP request with an AbortController timeout.
 * @param {string} path
 * @param {RequestOptions} [options]
 * @returns {Promise<any>}
 */
async function request(path, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS, signal, headers = {} } = {}) {
  const timeout = createTimeoutSignal(timeoutMs, signal);
  try {
    const response = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json', ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: timeout.signal,
    });
    return await readJsonPayload(response);
  } catch (error) {
    return rethrowRequestError(error, signal);
  } finally {
    timeout.cleanup();
  }
}

/** Typed API client wrapping all backend endpoints. */
export const api = {
  /** @returns {Promise<{ aiEnabled: boolean, moderation: boolean }>} */
  meta: () => request('/api/meta', { timeoutMs: 5000 }),
  /**
   * @param {string} query
   * @param {AbortSignal} [signal]
   * @returns {Promise<{ results: any[] }>}
   */
  geocode: (query, signal) => request(`/api/geocode?q=${encodeURIComponent(query)}`, { signal, timeoutMs: 8000 }),
  /** @param {{ lat: number, lon: number }} coords */
  air: ({ lat, lon }) => request(`/api/air?lat=${lat}&lon=${lon}`),
  /** @param {unknown} body */
  plan: (body) => request('/api/plan', { method: 'POST', body }),
  /** @param {unknown} body */
  ask: (body) => request('/api/ask', { method: 'POST', body }),
  /** @param {{ lat: number, lon: number, radiusKm: number, status?: string, category?: string }} params */
  complaints: ({ lat, lon, radiusKm, status, category }) => {
    const query = new URLSearchParams({ lat: String(lat), lon: String(lon), radiusKm: String(radiusKm) });
    if (status) query.set('status', status);
    if (category) query.set('category', category);
    return request(`/api/complaints?${query}`);
  },
  /** @param {unknown} body */
  report: (body) => request('/api/complaints', { method: 'POST', body }),
  /** @param {string} id */
  confirmReport: (id) => request(`/api/complaints/${encodeURIComponent(id)}/confirm`, { method: 'POST' }),
  /**
   * @param {string} id
   * @param {{ status: string, note: string }} body
   * @param {string} token
   */
  moderate: (id, body, token) =>
    request(`/api/complaints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
      headers: { authorization: `Bearer ${token}` },
    }),
};
