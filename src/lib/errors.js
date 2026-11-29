import { HTTP_STATUS } from './constants.js';

export const ERROR_CODES = Object.freeze({
  BAD_REQUEST: 'BAD_REQUEST',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  UNSUPPORTED_MEDIA_TYPE: 'UNSUPPORTED_MEDIA_TYPE',
  RATE_LIMITED: 'RATE_LIMITED',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});

/** @type {Record<number, string>} */
const STATUS_TO_CODE = Object.freeze({
  [HTTP_STATUS.badRequest]: ERROR_CODES.BAD_REQUEST,
  [HTTP_STATUS.unauthorized]: ERROR_CODES.UNAUTHORIZED,
  [HTTP_STATUS.forbidden]: ERROR_CODES.FORBIDDEN,
  [HTTP_STATUS.notFound]: ERROR_CODES.NOT_FOUND,
  [HTTP_STATUS.unsupportedMediaType]: ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
  [HTTP_STATUS.tooManyRequests]: ERROR_CODES.RATE_LIMITED,
  [HTTP_STATUS.badGateway]: ERROR_CODES.UPSTREAM_ERROR,
});

/** Error carrying an HTTP status, machine-readable code, and a message safe for clients. */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} publicMessage
   * @param {{ cause?: unknown, details?: unknown, code?: string }} [options]
   */
  constructor(status, publicMessage, { cause, details, code } = {}) {
    super(publicMessage, { cause });
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
    this.code = code ?? STATUS_TO_CODE[status] ?? ERROR_CODES.INTERNAL_ERROR;
  }
}

/** Raised when a third-party API fails or times out. */
export class UpstreamError extends HttpError {
  /**
   * @param {string} service
   * @param {unknown} [cause]
   */
  constructor(service, cause) {
    super(HTTP_STATUS.badGateway, `${service} is temporarily unavailable. Please try again shortly.`, {
      cause,
      code: ERROR_CODES.UPSTREAM_ERROR,
    });
    this.name = 'UpstreamError';
  }
}
