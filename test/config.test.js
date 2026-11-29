import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, validateConfig } from '../src/config.js';

const STRONG_SECRET = 'a'.repeat(32);

/** @returns {import('../src/types.js').Logger & { warnings: Array<{ event: string, fields?: Record<string, unknown> }> }} */
function makeLogger() {
  /** @type {Array<{ event: string, fields?: Record<string, unknown> }>} */
  const warnings = [];
  return {
    warnings,
    debug() {},
    info() {},
    warn(event, fields) {
      warnings.push({ event, fields });
    },
    error() {},
  };
}

describe('config validation', () => {
  it('accepts valid production configuration with strong secrets', () => {
    const logger = makeLogger();
    const config = loadConfig({
      NODE_ENV: 'production',
      COMPLAINTS_STORE: 'firestore',
      COMPLAINT_SALT: STRONG_SECRET,
      ADMIN_TOKEN: STRONG_SECRET,
    });
    const validated = validateConfig(config, logger);
    assert.equal(validated.complaints.adminToken, STRONG_SECRET);
    assert.equal(validated.complaints.salt, STRONG_SECRET);
    assert.equal(logger.warnings.length, 0);
  });

  it('throws in production with firestore when COMPLAINT_SALT is missing or too short', () => {
    const missingSalt = loadConfig({ NODE_ENV: 'production', COMPLAINTS_STORE: 'firestore' });
    assert.throws(() => validateConfig(missingSalt, makeLogger()), /COMPLAINT_SALT/);

    const shortSalt = loadConfig({
      NODE_ENV: 'production',
      COMPLAINTS_STORE: 'firestore',
      COMPLAINT_SALT: 'short-salt',
    });
    assert.throws(() => validateConfig(shortSalt, makeLogger()), /COMPLAINT_SALT/);
  });

  it('warns in production with memory store when COMPLAINT_SALT is missing or short', () => {
    const logger = makeLogger();
    const config = loadConfig({ NODE_ENV: 'production', COMPLAINTS_STORE: 'memory' });
    validateConfig(config, logger);
    assert.equal(logger.warnings.length, 1);
    assert.equal(logger.warnings[0].event, 'config.weak_complaint_salt');
  });

  it('does not warn about salt outside production', () => {
    const logger = makeLogger();
    const config = loadConfig({ NODE_ENV: 'development', COMPLAINTS_STORE: 'firestore' });
    validateConfig(config, logger);
    assert.equal(logger.warnings.length, 0);
  });

  it('disables moderation and warns when ADMIN_TOKEN is shorter than 32 characters', () => {
    const logger = makeLogger();
    const config = loadConfig({
      NODE_ENV: 'development',
      ADMIN_TOKEN: 'too-short',
    });
    const validated = validateConfig(config, logger);
    assert.equal(validated.complaints.adminToken, '');
    assert.equal(logger.warnings.length, 1);
    assert.equal(logger.warnings[0].event, 'config.weak_admin_token');
  });

  it('rejects structurally invalid config via zod', () => {
    const config = { ...loadConfig({}), port: 99999 };
    assert.throws(() => validateConfig(config, makeLogger()));
  });
});
