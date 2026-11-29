/**
 * Structured JSON logger. Cloud Run forwards stdout to Cloud Logging, which
 * reads `severity` and `message` from each line.
 * Never pass user free text or precise locations in here.
 * @param {{ level?: string, sink?: { log: (line: string) => void, error: (line: string) => void } }} [options]
 * @returns {import('../types.js').Logger}
 */
export function createLogger({ level = 'info', sink = console } = {}) {
  /** @type {Record<string, number>} */
  const order = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
  const threshold = order[level] ?? order.info;

  /**
   * @param {'debug' | 'info' | 'warn' | 'error'} severity
   * @param {string} message
   * @param {Record<string, unknown>} [fields]
   */
  const write = (severity, message, fields = {}) => {
    if (order[severity] < threshold) return;
    const line = JSON.stringify({
      severity: severity.toUpperCase(),
      message,
      time: new Date().toISOString(),
      ...fields,
    });
    (severity === 'error' ? sink.error : sink.log)(line);
  };

  return {
    debug: (/** @type {string} */ message, /** @type {Record<string, unknown>} */ fields = {}) =>
      write('debug', message, fields),
    info: (/** @type {string} */ message, /** @type {Record<string, unknown>} */ fields = {}) =>
      write('info', message, fields),
    warn: (/** @type {string} */ message, /** @type {Record<string, unknown>} */ fields = {}) =>
      write('warn', message, fields),
    error: (/** @type {string} */ message, /** @type {Record<string, unknown>} */ fields = {}) =>
      write('error', message, fields),
  };
}
