/**
 * Server-side operational constants (cache TTLs, rate-limit windows, HTTP limits).
 */

/** Upstream and AI response cache TTLs in milliseconds. */
export const CACHE_TTL_MS = Object.freeze({
  airQuality: 10 * 60_000,
  geocoding: 60 * 60_000,
  ai: 10 * 60_000,
});

/** Default API and AI rate-limit window (1 minute). */
export const RATE_LIMIT_WINDOW_MS = 60_000;

/** Community report submission rate-limit window (10 minutes). */
export const REPORT_RATE_LIMIT_WINDOW_MS = 10 * 60_000;

/** Maximum accepted JSON request body size. */
export const JSON_BODY_LIMIT = '16kb';

/** Standard HTTP status codes used by Express routes and error handlers. */
export const HTTP_STATUS = Object.freeze({
  ok: 200,
  created: 201,
  badRequest: 400,
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  unsupportedMediaType: 415,
  tooManyRequests: 429,
  internalError: 500,
  badGateway: 502,
});
