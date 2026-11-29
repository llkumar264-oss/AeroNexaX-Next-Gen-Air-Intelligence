import { randomBytes } from 'node:crypto';
import { z } from 'zod';

const MIN_SECRET_LENGTH = 32;

const configSchema = z.object({
  port: z.number().int().min(1).max(65535),
  nodeEnv: z.string().min(1),
  logLevel: z.enum(['debug', 'info', 'warn', 'error', 'silent']),
  gemini: z.object({
    apiKey: z.string(),
    useVertex: z.boolean(),
    project: z.string(),
    location: z.string().min(1),
    model: z.string().min(1),
    timeoutMs: z.number().int().positive(),
  }),
  upstream: z.object({
    airQualityUrl: z.string().url(),
    geocodingUrl: z.string().url(),
    timeoutMs: z.number().int().positive(),
  }),
  complaints: z.object({
    store: z.enum(['memory', 'firestore']),
    collection: z.string().min(1),
    databaseId: z.string(),
    projectId: z.string(),
    salt: z.string(),
    hasExplicitSalt: z.boolean(),
    adminToken: z.string(),
  }),
  rateLimit: z.object({
    windowMs: z.number().int().positive(),
    apiPerWindow: z.number().int().positive(),
    aiPerWindow: z.number().int().positive(),
    reportsPerTenMinutes: z.number().int().positive(),
  }),
});

/**
 * Parse an integer environment variable with a fallback.
 * @param {string | undefined} value
 * @param {number} fallback
 * @returns {number}
 */
const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/**
 * Load runtime configuration from environment variables.
 * @param {Record<string, string | undefined>} [env]
 * @returns {import('./types.js').Config}
 */
export function loadConfig(env = process.env) {
  const store = env.COMPLAINTS_STORE === 'firestore' ? 'firestore' : 'memory';
  const rawSalt = env.COMPLAINT_SALT ?? '';
  const hasExplicitSalt = rawSalt.length > 0;
  // In memory mode, a per-process random salt is acceptable for dev/tests,
  // but durable Firestore storage requires an explicit salt in production.
  const salt = hasExplicitSalt ? rawSalt : store === 'firestore' ? '' : randomBytes(16).toString('hex');

  return Object.freeze({
    port: toInt(env.PORT, 8080),
    nodeEnv: env.NODE_ENV ?? 'production',
    logLevel: env.LOG_LEVEL ?? 'info',
    gemini: Object.freeze({
      apiKey: env.GEMINI_API_KEY ?? '',
      useVertex: env.GOOGLE_GENAI_USE_VERTEXAI === 'true',
      project: env.GOOGLE_CLOUD_PROJECT ?? '',
      location: env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
      model: env.GEMINI_MODEL ?? 'gemini-3.6-flash',
      timeoutMs: toInt(env.GEMINI_TIMEOUT_MS, 20_000),
    }),
    upstream: Object.freeze({
      airQualityUrl: env.AIR_QUALITY_URL ?? 'https://air-quality-api.open-meteo.com/v1/air-quality',
      geocodingUrl: env.GEOCODING_URL ?? 'https://geocoding-api.open-meteo.com/v1/search',
      timeoutMs: toInt(env.UPSTREAM_TIMEOUT_MS, 8000),
    }),
    complaints: Object.freeze({
      store,
      collection: env.COMPLAINTS_COLLECTION ?? 'complaints',
      databaseId: env.FIRESTORE_DATABASE_ID ?? '',
      projectId: env.GOOGLE_CLOUD_PROJECT ?? '',
      salt,
      hasExplicitSalt,
      adminToken: env.ADMIN_TOKEN ?? '',
    }),
    rateLimit: Object.freeze({
      windowMs: 60_000,
      apiPerWindow: toInt(env.RATE_LIMIT_API, 120),
      aiPerWindow: toInt(env.RATE_LIMIT_AI, 10),
      reportsPerTenMinutes: toInt(env.RATE_LIMIT_REPORTS, 5),
    }),
  });
}

/**
 * Validate loaded configuration with Zod and enforce production secret rules.
 * Returns a frozen config (with moderation disabled if ADMIN_TOKEN is too short).
 * @param {import('./types.js').Config} config
 * @param {import('./types.js').Logger} [logger]
 * @returns {import('./types.js').Config}
 * @throws {Error}
 */
export function validateConfig(config, logger = console) {
  const parsed = configSchema.parse(config);
  const { nodeEnv, complaints } = parsed;
  const weakSalt = !complaints.hasExplicitSalt || complaints.salt.length < MIN_SECRET_LENGTH;

  if (nodeEnv === 'production' && weakSalt) {
    if (complaints.store === 'firestore') {
      throw new Error('COMPLAINT_SALT must be set and at least 32 characters in production with Firestore');
    }
    logger?.warn?.('config.weak_complaint_salt', {
      store: complaints.store,
      minLength: MIN_SECRET_LENGTH,
    });
  }

  let { adminToken } = complaints;
  if (adminToken.length > 0 && adminToken.length < MIN_SECRET_LENGTH) {
    logger?.warn?.('config.weak_admin_token', { minLength: MIN_SECRET_LENGTH });
    adminToken = '';
  }

  return Object.freeze({
    ...parsed,
    gemini: Object.freeze(parsed.gemini),
    upstream: Object.freeze(parsed.upstream),
    complaints: Object.freeze({ ...complaints, adminToken }),
    rateLimit: Object.freeze(parsed.rateLimit),
  });
}
