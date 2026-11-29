import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpError, UpstreamError } from '../src/lib/errors.js';
import { createLogger } from '../src/lib/logger.js';

test('createLogger filters by severity and routes error to sink.error', () => {
  /** @type {string[]} */
  const logs = [];
  /** @type {string[]} */
  const errors = [];
  const sink = {
    log: (/** @type {string} */ line) => logs.push(line),
    error: (/** @type {string} */ line) => errors.push(line),
  };

  const warnLogger = createLogger({ level: 'warn', sink });
  warnLogger.debug('skip-debug');
  warnLogger.info('skip-info');
  warnLogger.warn('keep-warn', { code: 1 });
  warnLogger.error('keep-error', { code: 2 });

  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0]).severity, 'WARN');
  assert.equal(JSON.parse(logs[0]).code, 1);
  assert.equal(errors.length, 1);
  assert.equal(JSON.parse(errors[0]).severity, 'ERROR');
});

test('createLogger defaults unknown level to info', () => {
  /** @type {string[]} */
  const logs = [];
  const logger = createLogger({
    level: 'unknown',
    sink: { log: (line) => logs.push(line), error: (line) => logs.push(line) },
  });
  logger.debug('hidden');
  logger.info('shown');
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0]).message, 'shown');
});

test('HttpError and UpstreamError expose status and code', () => {
  const err = new HttpError(400, 'Bad', { details: { field: 'x' }, code: 'BAD' });
  assert.equal(err.status, 400);
  assert.equal(err.code, 'BAD');
  const up = new UpstreamError('Geo', 503);
  assert.equal(up.status, 502);
});
