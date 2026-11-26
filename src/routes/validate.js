import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../lib/errors.js';

/** Parse with a zod schema or throw a 400 with field-level details. */
export function parse(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message }));
    throw new HttpError(400, 'Some of the details you sent are invalid.', { details });
  }
  return result.data;
}

const digest = (value) => createHash('sha256').update(value).digest();

/**
 * Bearer-token guard for moderator actions. Compares digests in constant time.
 * Moderation is turned off entirely when no token is configured.
 */
export function requireAdmin(adminToken) {
  return (req, _res, next) => {
    if (!adminToken) return next(new HttpError(403, 'Moderation is not enabled on this server.'));
    const supplied = (req.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!supplied || !timingSafeEqual(digest(supplied), digest(adminToken))) {
      return next(new HttpError(401, 'A valid moderator token is required.'));
    }
    return next();
  };
}
