import { createHash, timingSafeEqual } from 'node:crypto';
import { HTTP_STATUS } from '../lib/constants.js';
import { ERROR_CODES, HttpError } from '../lib/errors.js';

/**
 * Parse with a zod schema or throw a 400 with field-level details.
 * @template T
 * @param {import('zod').ZodType<T>} schema
 * @param {unknown} input
 * @returns {T}
 * @throws {HttpError}
 */
export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message }));
    throw new HttpError(HTTP_STATUS.badRequest, 'Some of the details you sent are invalid.', {
      details,
      code: ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return result.data;
}

const digest = (/** @type {string} */ value) => createHash('sha256').update(value).digest();

/**
 * Bearer-token guard for moderator actions. Compares digests in constant time.
 * Moderation is turned off entirely when no token is configured.
 * @param {string} adminToken
 * @returns {import('express').RequestHandler}
 */
export function requireAdmin(adminToken) {
  return (req, _res, next) => {
    if (!adminToken) return next(new HttpError(HTTP_STATUS.forbidden, 'Moderation is not enabled on this server.'));
    const supplied = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!supplied || !timingSafeEqual(digest(supplied), digest(adminToken))) {
      return next(new HttpError(HTTP_STATUS.unauthorized, 'A valid moderator token is required.'));
    }
    return next();
  };
}
