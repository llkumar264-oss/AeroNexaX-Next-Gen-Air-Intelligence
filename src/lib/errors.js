/** Error carrying an HTTP status and a message that is safe to show clients. */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} publicMessage
   * @param {{ cause?: unknown, details?: unknown }} [options]
   */
  constructor(status, publicMessage, { cause, details } = {}) {
    super(publicMessage, { cause });
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

/** Raised when a third-party API fails or times out. */
export class UpstreamError extends HttpError {
  constructor(service, cause) {
    super(502, `${service} is temporarily unavailable. Please try again shortly.`, { cause });
    this.name = 'UpstreamError';
  }
}
