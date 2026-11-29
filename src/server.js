import { loadConfig, validateConfig } from './config.js';
import { createApp } from './app.js';
import { createLogger } from './lib/logger.js';
import { createJsonFetcher } from './lib/http.js';
import { createAirQualityService } from './services/airQuality.js';
import { createGeocodingService } from './services/geocoding.js';
import { createAssistant, createGeminiClient } from './services/assistant.js';
import { createComplaintStore } from './services/complaintStore.js';
import { createComplaintService } from './services/complaints.js';

const rawConfig = loadConfig();
const logger = createLogger({ level: rawConfig.logLevel });
const config = validateConfig(rawConfig, logger);
const fetchJson = createJsonFetcher({ timeoutMs: config.upstream.timeoutMs });

const assistant = createAssistant({
  client: await createGeminiClient(config.gemini),
  model: config.gemini.model,
  timeoutMs: config.gemini.timeoutMs,
  logger,
});

const complaints = createComplaintService({
  store: await createComplaintStore({
    backend: config.complaints.store,
    projectId: config.complaints.projectId,
    databaseId: config.complaints.databaseId,
    collection: config.complaints.collection,
  }),
  assistant,
  salt: config.complaints.salt,
});

const app = createApp({
  config,
  logger,
  assistant,
  complaints,
  airQuality: createAirQualityService({ fetchJson, baseUrl: config.upstream.airQualityUrl }),
  geocoding: createGeocodingService({ fetchJson, baseUrl: config.upstream.geocodingUrl }),
});

const server = app.listen(config.port, () => {
  logger.info('server.started', {
    port: config.port,
    aiEnabled: assistant.enabled,
    model: config.gemini.model,
    complaintsStore: config.complaints.store,
  });
});

const SHUTDOWN_TIMEOUT_MS = 10_000;

// Cloud Run sends SIGTERM before stopping an instance. Finish in-flight requests first.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    logger.info('server.stopping', { signal });
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  });
}
