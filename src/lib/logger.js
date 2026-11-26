/**
 * Structured JSON logger. Cloud Run forwards stdout to Cloud Logging, which
 * reads `severity` and `message` from each line.
 * Never pass user free text or precise locations in here.
 */
export function createLogger({ level = 'info', sink = console } = {}) {
  const order = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
  const threshold = order[level] ?? order.info;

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
    debug: (message, fields) => write('debug', message, fields),
    info: (message, fields) => write('info', message, fields),
    warn: (message, fields) => write('warn', message, fields),
    error: (message, fields) => write('error', message, fields),
  };
}
