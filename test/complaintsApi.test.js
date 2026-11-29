import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/lib/logger.js';
import { createAirQualityService } from '../src/services/airQuality.js';
import { createGeocodingService } from '../src/services/geocoding.js';
import { createAssistant } from '../src/services/assistant.js';
import { createMemoryComplaintStore } from '../src/services/complaintStore.js';
import { createComplaintService } from '../src/services/complaints.js';
import { FIXTURE_START_EPOCH, geocodePayload, openMeteoPayload } from './helpers/fixtures.js';

const logger = createLogger({ level: 'silent' });
const ADMIN_TOKEN = 'moderator-secret-token';
/** @type {import('node:http').Server} */
let server;
/** @type {string} */
let baseUrl;

const triageReply = JSON.stringify({
  category: 'garbage_burning',
  severity: 5,
  summary: 'Plastic waste burning beside the market every evening.',
  authority: 'Municipal sanitation department',
  letter: 'To the Municipal sanitation department: please stop the nightly waste burning near the market.',
});

before(async () => {
  const config = loadConfig({ RATE_LIMIT_API: '1000', RATE_LIMIT_AI: '1000', RATE_LIMIT_REPORTS: '1000', ADMIN_TOKEN });
  const fetchJson = (/** @type {string} */ _service, /** @type {URL} */ url) =>
    Promise.resolve(url.hostname.startsWith('geo') ? geocodePayload : openMeteoPayload());
  const client = { models: { generateContent: () => Promise.resolve({ text: triageReply }) } };
  const assistant = createAssistant({ client, model: 'fake', timeoutMs: 1000, logger });
  const app = createApp({
    config,
    logger,
    assistant,
    airQuality: createAirQualityService({
      fetchJson,
      baseUrl: 'https://air.test/v1',
      now: () => FIXTURE_START_EPOCH + 9 * 3_600_000,
    }),
    geocoding: createGeocodingService({ fetchJson, baseUrl: 'https://geo.test/v1' }),
    complaints: createComplaintService({ store: createMemoryComplaintStore(), assistant, salt: 'test' }),
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(() => server.close());

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, headers?: Record<string, string> }} [options]
 */
const call = (path, { method = 'GET', body, headers = {} } = {}) =>
  fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });

const location = { lat: 28.6139, lon: 77.209, name: 'Connaught Place' };
const newReport = {
  location,
  category: 'other',
  description: 'Heaps of plastic burning behind the market every evening',
  severity: 4,
};

describe('community reports API', () => {
  /** @type {string} */
  let reportId;

  it('triages a new report with Gemini and stores it at ~100 m precision', async () => {
    const response = await call('/api/complaints', { method: 'POST', body: newReport });
    assert.equal(response.status, 201);
    const { outcome, item } = await response.json();
    assert.equal(outcome, 'created');
    assert.equal(item.category, 'garbage_burning');
    assert.equal(item.triageSource, 'gemini');
    assert.equal(item.lat, 28.614);
    assert.equal(item.voterHashes, undefined);
    reportId = item.id;
  });

  it('merges a nearby duplicate into a confirmation', async () => {
    const response = await call('/api/complaints', {
      method: 'POST',
      body: { ...newReport, location: { ...location, lat: 28.6141 } },
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
    const { outcome, item } = await response.json();
    assert.equal(response.status, 200);
    assert.equal(outcome, 'confirmed');
    assert.equal(item.id, reportId);
    assert.equal(item.confirmations, 2);
  });

  it('accepts only one confirmation per person', async () => {
    const first = await (await call(`/api/complaints/${reportId}/confirm`, { method: 'POST' })).json();
    assert.equal(first.added, false);
  });

  it('lists nearby reports with dashboard stats and filters', async () => {
    const body = await (await call('/api/complaints?lat=28.6139&lon=77.209&radiusKm=3')).json();
    assert.equal(body.items.length, 1);
    assert.equal(body.stats.total, 1);
    assert.equal(body.stats.byCategory[0].id, 'garbage_burning');
    const filtered = await (await call('/api/complaints?lat=28.6139&lon=77.209&status=resolved')).json();
    assert.equal(filtered.items.length, 0);
    assert.equal(filtered.stats.total, 1);
  });

  it('validates reports', async () => {
    const response = await call('/api/complaints', {
      method: 'POST',
      body: { ...newReport, category: 'aliens', description: '<b>hi</b>' },
    });
    assert.equal(response.status, 400);
    const fields = (await response.json()).error.details.map((/** @type {any} */ d) => d.field);
    assert.ok(fields.includes('category') && fields.includes('description'));
  });

  it('requires a moderator token to change status', async () => {
    const path = `/api/complaints/${reportId}`;
    const body = { status: 'resolved', note: 'Site cleared and fined' };
    assert.equal((await call(path, { method: 'PATCH', body })).status, 401);
    assert.equal((await call(path, { method: 'PATCH', body, headers: { authorization: 'Bearer wrong' } })).status, 401);

    const ok = await call(path, { method: 'PATCH', body, headers: { authorization: `Bearer ${ADMIN_TOKEN}` } });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).item.status, 'resolved');
  });

  it('returns 404 for unknown reports and 400 for malformed ids', async () => {
    const auth = { authorization: `Bearer ${ADMIN_TOKEN}` };
    const missing = await call(`/api/complaints/${crypto.randomUUID()}/confirm`, { method: 'POST' });
    assert.equal(missing.status, 404);
    const bad = await call('/api/complaints/not-a-uuid', { method: 'PATCH', body: { status: 'open' }, headers: auth });
    assert.equal(bad.status, 400);
  });

  it('advertises moderation in meta', async () => {
    assert.deepEqual(await (await call('/api/meta')).json(), { aiEnabled: true, moderation: true });
  });
});
