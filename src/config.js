import { randomBytes } from 'node:crypto';

/**
 * Runtime configuration, read once from the environment.
 * Secrets stay on the server and are never sent to the browser.
 */
const toInt = (value, fallback) => {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function loadConfig(env = process.env) {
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
      store: env.COMPLAINTS_STORE === 'firestore' ? 'firestore' : 'memory',
      collection: env.COMPLAINTS_COLLECTION ?? 'complaints',
      databaseId: env.FIRESTORE_DATABASE_ID ?? '',
      projectId: env.GOOGLE_CLOUD_PROJECT ?? '',
      // Used to hash reporter IPs. Set it in production so hashes survive restarts.
      salt: env.COMPLAINT_SALT || randomBytes(16).toString('hex'),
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
