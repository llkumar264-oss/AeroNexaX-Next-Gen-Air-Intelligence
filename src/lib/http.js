import { UpstreamError } from './errors.js';

const DEFAULT_TIMEOUT_MS = 8000;

/**
 * Create a JSON GET helper with a hard timeout.
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 */
export function createJsonFetcher({ fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  /**
   * @param {string} service human-readable name used in errors
   * @param {URL} url
   */
  return async function fetchJson(service, url) {
    let response;
    try {
      response = await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new UpstreamError(service, error);
    }
    if (!response.ok) {
      throw new UpstreamError(service, new Error(`HTTP ${response.status}`));
    }
    return response.json();
  };
}
