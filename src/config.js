import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { RATE_LIMIT_WINDOW_MS } from './lib/constants.js';

const MIN_SECRET_LENGTH = 32;
const MAX_PORT = 65_535;
const DEFAULT_PORT = 8080;
const DECIMAL_RADIX = 10;
const SALT_BYTES = 16;
const DEFAULT_GEMINI_TIMEOUT_MS = 20_000;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 8000;
const DEFAULT_RATE_LIMIT_API = 120;
const DEFAULT_RATE_LIMIT_AI = 10;
const DEFAULT_RATE_LIMIT_REPORTS = 5;

const configSchema = z.object({
  port: z.number().int().min(1).max(MAX_PORT),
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
  const parsed = Number.parseInt(value ?? '', DECIMAL_RADIX);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** @param {Record<string, string | undefined>} env */
function loadGeminiConfig(env) {
  return Object.freeze({
    apiKey: env.GEMINI_API_KEY ?? '',
    useVertex: env.GOOGLE_GENAI_USE_VERTEXAI === 'true',
    project: env.GOOGLE_CLOUD_PROJECT ?? '',
    location: env.GOOGLE_CLOUD_LOCATION ?? 'us-central1',
    model: env.GEMINI_MODEL ?? 'gemini-3.6-flash',
    timeoutMs: toInt(env.GEMINI_TIMEOUT_MS, DEFAULT_GEMINI_TIMEOUT_MS),
  });
}

/** @param {Record<string, string | undefined>} env */
function loadUpstreamConfig(env) {
  return Object.freeze({
    airQualityUrl: env.AIR_QUALITY_URL ?? 'https://air-quality-api.open-meteo.com/v1/air-quality',
    geocodingUrl: env.GEOCODING_URL ?? 'https://geocoding-api.open-meteo.com/v1/search',
    timeoutMs: toInt(env.UPSTREAM_TIMEOUT_MS, DEFAULT_UPSTREAM_TIMEOUT_MS),
  });
}

/** @param {Record<string, string | undefined>} env */
function loadComplaintsConfig(env) {
  const store = env.COMPLAINTS_STORE === 'firestore' ? 'firestore' : 'memory';
  const rawSalt = env.COMPLAINT_SALT ?? '';
  const hasExplicitSalt = rawSalt.length > 0;
  // In memory mode, a per-process random salt is acceptable for dev/tests,
  // but durable Firestore storage requires an explicit salt in production.
  const fallbackSalt = store === 'firestore' ? '' : randomBytes(SALT_BYTES).toString('hex');
  return Object.freeze({
    store,
    collection: env.COMPLAINTS_COLLECTION ?? 'complaints',
    databaseId: env.FIRESTORE_DATABASE_ID ?? '',
    projectId: env.GOOGLE_CLOUD_PROJECT ?? '',
    salt: hasExplicitSalt ? rawSalt : fallbackSalt,
    hasExplicitSalt,
    adminToken: env.ADMIN_TOKEN ?? '',
  });
}

/** @param {Record<string, string | undefined>} env */
function loadRateLimitConfig(env) {
  return Object.freeze({
    windowMs: RATE_LIMIT_WINDOW_MS,
    apiPerWindow: toInt(env.RATE_LIMIT_API, DEFAULT_RATE_LIMIT_API),
    aiPerWindow: toInt(env.RATE_LIMIT_AI, DEFAULT_RATE_LIMIT_AI),
    reportsPerTenMinutes: toInt(env.RATE_LIMIT_REPORTS, DEFAULT_RATE_LIMIT_REPORTS),
  });
}

/**
 * Load runtime configuration from environment variables.
 * @param {Record<string, string | undefined>} [env]
 * @returns {import('./types.js').Config}
 */
export function loadConfig(env = process.env) {
  return Object.freeze({
    port: toInt(env.PORT, DEFAULT_PORT),
    nodeEnv: env.NODE_ENV ?? 'production',
    logLevel: env.LOG_LEVEL ?? 'info',
    gemini: loadGeminiConfig(env),
    upstream: loadUpstreamConfig(env),
    complaints: loadComplaintsConfig(env),
    rateLimit: loadRateLimitConfig(env),
  });
}

/**
 * @param {string} nodeEnv
 * @param {import('./types.js').Config['complaints']} complaints
 * @param {import('./types.js').Logger} logger
 */
function checkComplaintSalt(nodeEnv, complaints, logger) {
  const weakSalt = !complaints.hasExplicitSalt || complaints.salt.length < MIN_SECRET_LENGTH;
  if (nodeEnv !== 'production' || !weakSalt) return;
  if (complaints.store === 'firestore') {
    throw new Error('COMPLAINT_SALT must be set and at least 32 characters in production with Firestore');
  }
  logger.warn('config.weak_complaint_salt', {
    store: complaints.store,
    minLength: MIN_SECRET_LENGTH,
  });
}

/**
 * @param {string} adminToken
 * @param {import('./types.js').Logger} logger
 * @returns {string}
 */
function checkAdminToken(adminToken, logger) {
  if (adminToken.length > 0 && adminToken.length < MIN_SECRET_LENGTH) {
    logger.warn('config.weak_admin_token', { minLength: MIN_SECRET_LENGTH });
    return '';
  }
  return adminToken;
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
  checkComplaintSalt(parsed.nodeEnv, parsed.complaints, logger);
  const adminToken = checkAdminToken(parsed.complaints.adminToken, logger);

  return Object.freeze({
    ...parsed,
    gemini: Object.freeze(parsed.gemini),
    upstream: Object.freeze(parsed.upstream),
    complaints: Object.freeze({ ...parsed.complaints, adminToken }),
    rateLimit: Object.freeze(parsed.rateLimit),
  });
}
