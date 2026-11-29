import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createLogger } from '../src/lib/logger.js';
import { UpstreamError } from '../src/lib/errors.js';
import { createAirQualityService } from '../src/services/airQuality.js';
import { createGeocodingService } from '../src/services/geocoding.js';
import { createAssistant } from '../src/services/assistant.js';
import { createMemoryComplaintStore } from '../src/services/complaintStore.js';
import { createComplaintService } from '../src/services/complaints.js';
import { FIXTURE_START_EPOCH, geocodePayload, openMeteoPayload, sampleProfile } from './helpers/fixtures.js';

const logger = createLogger({ level: 'silent' });
/** @type {import('node:http').Server} */
let server;
/** @type {string} */
let baseUrl;
/** @type {string[]} */
const upstreamCalls = [];

/**
 * Fake upstream: fails for latitude 0 to simulate an outage.
 * @param {string} service
 * @param {URL} url
 */
function fakeFetchJson(service, url) {
  upstreamCalls.push(url.toString());
  if (url.searchParams.get('latitude') === '0.00') return Promise.reject(new UpstreamError(service, new Error('down')));
  return Promise.resolve(url.hostname.startsWith('geo') ? geocodePayload : openMeteoPayload());
}

before(async () => {
  const config = loadConfig({ RATE_LIMIT_API: '1000', RATE_LIMIT_AI: '1000' });
  const assistant = createAssistant({ client: null, model: 'm', timeoutMs: 100, logger });
  const app = createApp({
    config,
    logger,
    airQuality: createAirQualityService({
      fetchJson: fakeFetchJson,
      baseUrl: 'https://air.test/v1',
      now: () => FIXTURE_START_EPOCH + 9 * 3_600_000,
    }),
    geocoding: createGeocodingService({ fetchJson: fakeFetchJson, baseUrl: 'https://geo.test/v1' }),
    assistant,
    complaints: createComplaintService({ store: createMemoryComplaintStore(), assistant, salt: 'test' }),
  });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address());
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(() => server.close());

const get = (/** @type {string} */ path) => fetch(`${baseUrl}${path}`);
const post = (/** @type {string} */ path, /** @type {unknown} */ body) =>
  fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const location = { lat: 28.61, lon: 77.21, name: 'New Delhi' };

describe('HTTP API', () => {
  it('reports health', async () => {
    assert.deepEqual(await (await get('/healthz')).json(), { status: 'ok' });
  });

  it('sends strict security headers', async () => {
    const response = await get('/');
    assert.equal(response.status, 200);
    const csp = response.headers.get('content-security-policy') ?? '';
    for (const directive of [
      "default-src 'self'",
      "script-src 'self'",
      "script-src-attr 'none'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "manifest-src 'self'",
      "worker-src 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      'upgrade-insecure-requests',
      "require-trusted-types-for 'script'",
    ]) {
      assert.match(csp, new RegExp(directive));
    }
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const pp = response.headers.get('permissions-policy') ?? '';
    for (const feature of [
      'geolocation=(self)',
      'camera=()',
      'microphone=()',
      'payment=()',
      'usb=()',
      'interest-cohort=()',
      'browsing-topics=()',
      'accelerometer=()',
      'gyroscope=()',
      'magnetometer=()',
      'display-capture=()',
    ]) {
      assert.ok(pp.includes(feature), `Missing Permissions-Policy feature: ${feature}`);
    }
  });

  it('serves the shared domain modules to the browser', async () => {
    const response = await get('/shared/exposure.js');
    assert.equal(response.status, 200);
    assert.match(await response.text(), /export function indoorConcentration/);
  });

  it('returns conditions, indices and clean-air windows', async () => {
    const body = await (await get('/api/air?lat=28.61&lon=77.21')).json();
    assert.equal(body.indices.naqi.label, 'Very poor');
    assert.equal(body.windows.best.start, '13:00');
    assert.equal(body.hourly.length, 24);
    assert.equal(body.outlook.filter((/** @type {any} */ day) => day.isBest).length, 1);
  });

  it('rounds coordinates before calling upstream and caches the result', async () => {
    upstreamCalls.length = 0;
    await get('/api/air?lat=19.0761&lon=72.8777');
    await get('/api/air?lat=19.0789&lon=72.8812');
    assert.equal(upstreamCalls.length, 1);
    assert.match(upstreamCalls[0], /latitude=19\.08&longitude=72\.88/);
  });

  it('validates coordinates', async () => {
    const response = await get('/api/air?lat=200&lon=abc');
    assert.equal(response.status, 400);
    const { error } = await response.json();
    assert.deepEqual(error.details.map((/** @type {any} */ d) => d.field).sort(), ['lat', 'lon']);
  });

  it('maps upstream outages to 502 without leaking internals', async () => {
    const response = await get('/api/air?lat=0&lon=0');
    assert.equal(response.status, 502);
    assert.doesNotMatch(JSON.stringify(await response.json()), /down/);
  });

  it('searches places', async () => {
    const body = await (await get('/api/geocode?q=Delhi')).json();
    assert.equal(body.results[0].region, 'Delhi, India');
  });

  it('builds a quantified plan with a narrative', async () => {
    const response = await post('/api/plan', { location, profile: sampleProfile(), language: 'en' });
    assert.equal(response.status, 200);
    const plan = await response.json();
    assert.ok(plan.totals.exposureReductionPct > 0);
    assert.equal(plan.narrative.source, 'rules');
    assert.ok(plan.actions.length > 3);
  });

  it('rejects invalid profiles with field details', async () => {
    const profile = sampleProfile({ household: { size: 0 }, commute: { mode: 'rocket' } });
    const response = await post('/api/plan', { location, profile });
    assert.equal(response.status, 400);
    const fields = (await response.json()).error.details.map((/** @type {any} */ d) => d.field);
    assert.ok(fields.includes('profile.household.size') && fields.includes('profile.commute.mode'));
  });

  it('rejects markup in place names', async () => {
    const response = await post('/api/plan', { location: { ...location, name: '<script>' }, profile: sampleProfile() });
    assert.equal(response.status, 400);
  });

  it('rejects malformed and oversized JSON', async () => {
    assert.equal((await post('/api/plan', '{"broken"')).status, 400);
    assert.equal((await post('/api/plan', JSON.stringify({ pad: 'x'.repeat(20_000) }))).status, 400);
  });

  it('answers questions (rule mode when AI is off)', async () => {
    const response = await post('/api/ask', {
      location,
      profile: sampleProfile(),
      question: 'Can my kids play outside?',
    });
    assert.equal((await response.json()).source, 'rules');
  });

  it('refuses moderation when no admin token is configured', async () => {
    const response = await fetch(`${baseUrl}/api/complaints/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: 'Bearer anything' },
      body: JSON.stringify({ status: 'resolved' }),
    });
    assert.equal(response.status, 403);
  });

  it('files reports with rule-based triage when AI is off', async () => {
    const response = await post('/api/complaints', {
      location,
      category: 'construction_dust',
      description: 'Uncovered sand piles blowing across the road',
    });
    assert.equal(response.status, 201);
    const { item } = await response.json();
    assert.equal(item.triageSource, 'rules');
    assert.match(item.letter, /Construction or demolition dust/);
  });

  it('returns JSON 404s for unknown API routes', async () => {
    const response = await get('/api/nope');
    assert.equal(response.status, 404);
    assert.equal((await response.json()).error.message, 'Not found.');
  });

  it('rejects unknown keys on strict request schemas', async () => {
    const response = await post('/api/plan', {
      location,
      profile: sampleProfile(),
      extraField: 'unexpected',
    });
    assert.equal(response.status, 400);
    const queryResponse = await get('/api/air?lat=28.61&lon=77.21&unknown=1');
    assert.equal(queryResponse.status, 400);
  });

  it('strips control characters from free text inputs', async () => {
    const response = await post('/api/complaints', {
      location: { lat: 28.62, lon: 77.22, name: 'Test Park' },
      category: 'construction_dust',
      description: 'Burning\u0000 trash\u0007 near\u001f school gate',
    });
    assert.equal(response.status, 201);
    const { item } = await response.json();
    assert.doesNotMatch(item.summary, /\p{Cc}/u);
    assert.match(item.letter, /Details: Burning {2}trash {2}near {2}school gate/);
  });

  it('rejects non-JSON content types on POST and PATCH with 415', async () => {
    const postRes = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: JSON.stringify({ location, profile: sampleProfile() }),
    });
    assert.equal(postRes.status, 415);

    const patchRes = await fetch(`${baseUrl}/api/complaints/${crypto.randomUUID()}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'status=resolved',
    });
    assert.equal(patchRes.status, 415);
  });
});
